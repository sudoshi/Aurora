import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getEcho, type RealtimeStatus } from "@/lib/echo";
import { useRealtimeStatus } from "@/lib/useRealtime";
import { useAuthStore } from "@/stores/authStore";
import type { Message, ReactionSummary } from "../types";
import { fetchMessages, fetchReplies, type RepliesPage } from "../api/messages";

const MESSAGES_KEY = "commons-messages";

type RepliesCache = RepliesPage | Message[];

function mapRepliesCache(
  old: RepliesCache | undefined,
  updater: (messages: Message[]) => Message[],
): RepliesCache | undefined {
  if (!old) return old;
  if (Array.isArray(old)) {
    return updater(old);
  }
  return {
    ...old,
    data: updater(old.data),
  };
}

function getRepliesList(data: RepliesCache | undefined): Message[] {
  if (!data) return [];
  return Array.isArray(data) ? data : data.data;
}

/**
 * Merge freshly fetched latest channel messages (newest-first) with any
 * already-loaded older messages in cache, keeping latest server fields on ID
 * collisions and preserving older pages below the latest window.
 */
export function mergeChannelMessages(
  existing: Message[] | undefined,
  latest: Message[],
): Message[] {
  const byId = new Map<number, Message>();
  for (const m of existing ?? []) {
    byId.set(m.id, m);
  }
  for (const m of latest) {
    byId.set(m.id, m);
  }
  return Array.from(byId.values()).sort((a, b) => b.id - a.id);
}

/**
 * Merge freshly fetched latest thread replies (oldest-first) with any
 * already-loaded older replies in cache while preserving pagination metadata.
 */
export function mergeRepliesCache(
  existing: RepliesCache | undefined,
  fresh: RepliesPage,
): RepliesPage {
  const prevItems = getRepliesList(existing);
  const byId = new Map<number, Message>();
  for (const m of prevItems) {
    byId.set(m.id, m);
  }
  for (const m of fresh.data) {
    byId.set(m.id, m);
  }
  const merged = Array.from(byId.values()).sort((a, b) => a.id - b.id);
  const prevMeta = !Array.isArray(existing) ? existing?.meta : undefined;
  const oldestCachedId = merged.length > 0 ? merged[0].id : null;
  const oldestFreshId =
    fresh.data.length > 0
      ? Math.min(...fresh.data.map((m) => m.id))
      : null;
  const hasOlderCached =
    oldestCachedId != null &&
    oldestFreshId != null &&
    oldestCachedId < oldestFreshId;

  return {
    data: merged,
    meta: hasOlderCached && prevMeta
      ? prevMeta
      : {
          has_more: fresh.meta.has_more,
          next_before_id: fresh.meta.next_before_id,
        },
  };
}

// Exact broadcast event names for App\Events\Commons\* (leading dot bypasses Echo namespace prefix).
export const EVENT_MESSAGE_SENT = ".App\\Events\\Commons\\MessageSent";
export const EVENT_MESSAGE_UPDATED = ".App\\Events\\Commons\\MessageUpdated";
export const EVENT_REACTION_UPDATED = ".App\\Events\\Commons\\ReactionUpdated";

interface SubscribablePrivateChannel {
  listen: (event: string, cb: (payload: never) => void) => SubscribablePrivateChannel;
  subscribed?: (cb: () => void) => SubscribablePrivateChannel;
}

/**
 * Subscribe to real-time message events for a channel.
 * Appends/updates messages in the TanStack Query cache without requiring a refetch,
 * and catches up on missed messages on `.subscribed()` ACK and socket reconnect
 * by refetching and merging latest messages and active reply threads.
 */
export function useChannelSubscription(
  channelId: number | undefined,
  slug: string,
): void {
  const qc = useQueryClient();
  const realtimeStatus = useRealtimeStatus();
  const echoReady = realtimeStatus !== "disabled" && Boolean(getEcho());
  const activeSlugRef = useRef(slug);
  activeSlugRef.current = slug;
  const prevStatusRef = useRef<RealtimeStatus>(realtimeStatus);

  const catchUpLatest = useCallback(
    async (targetSlug: string) => {
      if (!targetSlug) return;
      try {
        const latest = await fetchMessages(targetSlug);
        if (activeSlugRef.current !== targetSlug) return;
        qc.setQueryData<Message[]>([MESSAGES_KEY, targetSlug], (old) =>
          mergeChannelMessages(old, latest),
        );
      } catch {
        // Ignore transient catch-up failures; polling fallback covers degraded states.
      }

      const activeReplyQueries = qc.getQueryCache().findAll({
        queryKey: [MESSAGES_KEY, targetSlug, "replies"],
        type: "active",
      });

      await Promise.all(
        activeReplyQueries.map(async (query) => {
          const parentId = query.queryKey[3];
          if (typeof parentId !== "number") return;
          try {
            const fresh = await fetchReplies(targetSlug, parentId);
            if (activeSlugRef.current !== targetSlug) return;
            qc.setQueryData<RepliesCache>(query.queryKey, (old) =>
              mergeRepliesCache(old, fresh),
            );
          } catch {
            // Ignore transient thread catch-up failures.
          }
        }),
      );
    },
    [qc],
  );

  useEffect(() => {
    if (!channelId || !echoReady) return;

    const echo = getEcho();
    if (!echo) return;

    let unsubscribed = false;
    const channelName = `commons.channel.${channelId}`;
    const channel = echo.private(channelName) as unknown as SubscribablePrivateChannel;

    const triggerCatchUp = () => {
      if (unsubscribed) return;
      void catchUpLatest(slug);
    };

    channel
      .listen(EVENT_MESSAGE_SENT, (event: { message: Message }) => {
        if (event.message.parent_id) {
          qc.setQueryData<Message[]>([MESSAGES_KEY, slug], (old) => {
            if (!old) return old;
            return old.map((m) =>
              m.id === event.message.parent_id
                ? {
                    ...m,
                    reply_count: (m.reply_count ?? 0) + 1,
                    latest_reply_at: event.message.created_at,
                  }
                : m,
            );
          });
          qc.setQueryData<RepliesCache>(
            [MESSAGES_KEY, slug, "replies", event.message.parent_id],
            (old) =>
              mapRepliesCache(old, (items) => {
                if (items.some((m) => m.id === event.message.id)) return items;
                return [...items, event.message].sort((a, b) => a.id - b.id);
              }),
          );
        } else {
          qc.setQueryData<Message[]>([MESSAGES_KEY, slug], (old) => {
            if (!old) return [event.message];
            if (old.some((m) => m.id === event.message.id)) return old;
            return [event.message, ...old];
          });
        }
      })
      .listen(
        EVENT_MESSAGE_UPDATED,
        (event: { message: Partial<Message>; action: string }) => {
          qc.setQueryData<Message[]>([MESSAGES_KEY, slug], (old) => {
            if (!old) return old;
            return old.map((m) =>
              m.id === event.message.id ? { ...m, ...event.message } : m,
            );
          });

          qc.getQueriesData<RepliesCache>({ queryKey: [MESSAGES_KEY, slug, "replies"] })
            .forEach(([queryKey, data]) => {
              const items = getRepliesList(data);
              if (!items.some((m) => m.id === event.message.id)) return;
              qc.setQueryData<RepliesCache>(queryKey, (old) =>
                mapRepliesCache(old, (list) =>
                  list.map((m) =>
                    m.id === event.message.id ? { ...m, ...event.message } : m,
                  ),
                ),
              );
            });
        },
      )
      .listen(
        EVENT_REACTION_UPDATED,
        (event: {
          message_id: number;
          emoji: string;
          user: { id: number; name: string };
          action: "added" | "removed";
          summary: Record<string, { count: number; users: { id: number; name: string }[] }>;
        }) => {
          const currentUserId = useAuthStore.getState().user?.id;

          const enrichedSummary: ReactionSummary = {};
          for (const [emoji, data] of Object.entries(event.summary)) {
            enrichedSummary[emoji] = {
              ...data,
              reacted: data.users.some((u) => u.id === currentUserId),
            };
          }

          qc.setQueryData<Message[]>([MESSAGES_KEY, slug], (old) => {
            if (!old) return old;
            return old.map((m) =>
              m.id === event.message_id
                ? { ...m, reactions: enrichedSummary }
                : m,
            );
          });

          qc.getQueriesData<RepliesCache>({ queryKey: [MESSAGES_KEY, slug, "replies"] })
            .forEach(([queryKey, data]) => {
              const items = getRepliesList(data);
              if (!items.some((m) => m.id === event.message_id)) return;
              qc.setQueryData<RepliesCache>(queryKey, (old) =>
                mapRepliesCache(old, (list) =>
                  list.map((m) =>
                    m.id === event.message_id
                      ? { ...m, reactions: enrichedSummary }
                      : m,
                  ),
                ),
              );
            });
        },
      );

    if (typeof channel.subscribed === "function") {
      channel.subscribed(triggerCatchUp);
    }

    return () => {
      unsubscribed = true;
      echo.leave(channelName);
    };
  }, [channelId, slug, qc, echoReady, catchUpLatest]);

  // Also catch up when the socket reconnects from a degraded state.
  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = realtimeStatus;
    if (
      channelId &&
      slug &&
      realtimeStatus === "connected" &&
      (prev === "disconnected" || prev === "unavailable")
    ) {
      void catchUpLatest(slug);
    }
  }, [channelId, slug, realtimeStatus, catchUpLatest]);
}
