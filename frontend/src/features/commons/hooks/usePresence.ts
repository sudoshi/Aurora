import { useEffect, useRef, useSyncExternalStore } from "react";
import { getEcho, type RealtimeStatus } from "@/lib/echo";
import { useRealtimeStatus } from "@/lib/useRealtime";
import type { PresenceUser } from "../types";

const PRESENCE_CHANNEL = "commons.online";
const RECONNECT_HERE_GRACE_MS = 1500;

type EchoClient = NonNullable<ReturnType<typeof getEcho>>;

let activeUsers: PresenceUser[] = [];
let subscriberCount = 0;
let joinedEcho: EchoClient | null = null;
let joinGeneration = 0;
let awaitingReconnectHere = false;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
const presenceListeners = new Set<() => void>();

function notifyPresence(): void {
  presenceListeners.forEach((cb) => cb());
}

function subscribePresenceStore(cb: () => void): () => void {
  presenceListeners.add(cb);
  return () => {
    presenceListeners.delete(cb);
  };
}

function getPresenceSnapshot(): PresenceUser[] {
  return activeUsers;
}

function dedupeUsers(users: PresenceUser[]): PresenceUser[] {
  const byId = new Map<number, PresenceUser>();
  for (const user of users) {
    byId.set(user.id, user);
  }
  return Array.from(byId.values());
}

function clearReconnectTimer(): void {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function teardownPresenceChannel(clearUsers: boolean): void {
  clearReconnectTimer();
  awaitingReconnectHere = false;
  // Invalidate any in-flight callbacks from the previous subscription.
  joinGeneration += 1;
  if (joinedEcho) {
    const prevEcho = joinedEcho;
    joinedEcho = null;
    prevEcho.leave(PRESENCE_CHANNEL);
  }
  if (clearUsers && activeUsers.length > 0) {
    activeUsers = [];
    notifyPresence();
  }
}

function joinPresenceChannel(echo: EchoClient): void {
  clearReconnectTimer();
  const generation = ++joinGeneration;
  joinedEcho = echo;

  echo
    .join(PRESENCE_CHANNEL)
    .here((users: PresenceUser[]) => {
      if (generation !== joinGeneration || joinedEcho !== echo) return;
      awaitingReconnectHere = false;
      clearReconnectTimer();
      activeUsers = dedupeUsers(users);
      notifyPresence();
    })
    .joining((user: PresenceUser) => {
      if (generation !== joinGeneration || joinedEcho !== echo) return;
      const idx = activeUsers.findIndex((u) => u.id === user.id);
      if (idx === -1) {
        activeUsers = [...activeUsers, user];
      } else {
        const next = [...activeUsers];
        next[idx] = user;
        activeUsers = next;
      }
      notifyPresence();
    })
    .leaving((user: PresenceUser) => {
      if (generation !== joinGeneration || joinedEcho !== echo) return;
      const next = activeUsers.filter((u) => u.id !== user.id);
      if (next.length !== activeUsers.length) {
        activeUsers = next;
        notifyPresence();
      }
    });
}

function attachPresence(echo: EchoClient): () => void {
  subscriberCount += 1;

  if (joinedEcho !== echo) {
    if (joinedEcho) {
      teardownPresenceChannel(true);
    }
    joinPresenceChannel(echo);
  }

  return () => {
    subscriberCount = Math.max(0, subscriberCount - 1);
    if (subscriberCount === 0) {
      teardownPresenceChannel(true);
    }
  };
}

function markPresenceDisconnected(): void {
  if (joinedEcho && subscriberCount > 0) {
    awaitingReconnectHere = true;
    clearReconnectTimer();
  }
}

function ensurePresenceAfterReconnect(echo: EchoClient): void {
  if (subscriberCount === 0) return;

  if (joinedEcho !== echo) {
    teardownPresenceChannel(true);
    joinPresenceChannel(echo);
    return;
  }

  if (!awaitingReconnectHere || reconnectTimer !== null) return;

  // Pusher normally re-subscribes active presence channels automatically on
  // reconnect and delivers a fresh `.here()` snapshot. If `.here()` has not
  // arrived after a brief grace period, force a clean re-join so membership
  // recovers without churning healthy reconnects.
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (!awaitingReconnectHere || subscriberCount === 0 || joinedEcho !== echo) {
      return;
    }
    teardownPresenceChannel(false);
    joinPresenceChannel(echo);
  }, RECONNECT_HERE_GRACE_MS);
}

function useSharedPresenceLifecycle(): void {
  const realtimeStatus = useRealtimeStatus();
  const activeEcho = realtimeStatus === "disabled" ? null : getEcho();
  const prevStatusRef = useRef<RealtimeStatus>(realtimeStatus);

  // Depend on the stable Echo instance (not realtimeStatus), so
  // connecting -> connected never triggers leave/join churn.
  useEffect(() => {
    if (!activeEcho) {
      if (subscriberCount === 0 && (joinedEcho || activeUsers.length > 0)) {
        teardownPresenceChannel(true);
      }
      return;
    }
    return attachPresence(activeEcho);
  }, [activeEcho]);

  // Track disconnect -> reconnect transitions to guarantee fresh membership.
  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = realtimeStatus;

    if (realtimeStatus === "disconnected" || realtimeStatus === "unavailable") {
      markPresenceDisconnected();
    } else if (
      realtimeStatus === "connected" &&
      (prev === "disconnected" || prev === "unavailable") &&
      activeEcho
    ) {
      ensurePresenceAfterReconnect(activeEcho);
    }
  }, [realtimeStatus, activeEcho]);
}

/**
 * Join the presence channel without tracking state in the caller.
 * Safe to mount in DashboardLayout alongside usePresence() in CommonsLayout
 * thanks to ref-counted channel sharing, and automatically attaches once Echo
 * initializes after mount without churning across connecting -> connected.
 */
export function useGlobalPresence(): void {
  useSharedPresenceLifecycle();
}

/**
 * Subscribe to the global Commons presence channel.
 * Returns the list of currently online users, updating reliably even when Echo
 * initializes after component mount, and returning [] cleanly when Reverb is off.
 */
export function usePresence(): PresenceUser[] {
  useSharedPresenceLifecycle();
  return useSyncExternalStore(subscribePresenceStore, getPresenceSnapshot);
}
