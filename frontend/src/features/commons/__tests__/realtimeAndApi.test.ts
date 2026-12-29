import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { setEcho, getEcho } from "@/lib/echo";
import * as useRealtimeMod from "@/lib/useRealtime";
import * as messagesApi from "../api/messages";
import {
  useChannelSubscription,
  EVENT_MESSAGE_SENT,
  EVENT_MESSAGE_UPDATED,
  EVENT_REACTION_UPDATED,
} from "../hooks/useEcho";
import { usePresence, useGlobalPresence } from "../hooks/usePresence";
import type { Message, PresenceUser } from "../types";

function createWrapper(qc: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children);
  };
}

describe("Commons realtime Echo hooks", () => {
  beforeEach(() => {
    setEcho(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setEcho(null);
  });

  it("listens for exact App\\Events\\Commons\\* event names and updates query cache", () => {
    const listeners = new Map<string, (payload: unknown) => void>();
    const leaveMock = vi.fn();
    const channelMock = {
      listen: vi.fn((event: string, cb: (payload: unknown) => void) => {
        listeners.set(event, cb);
        return channelMock;
      }),
    };
    const fakeEcho = {
      private: vi.fn(() => channelMock),
      leave: leaveMock,
    };

    vi.spyOn(useRealtimeMod, "useRealtimeStatus").mockReturnValue("connected");
    setEcho(fakeEcho as unknown as ReturnType<typeof getEcho>);

    const qc = new QueryClient();
    const { unmount } = renderHook(() => useChannelSubscription(42, "general"), {
      wrapper: createWrapper(qc),
    });

    expect(fakeEcho.private).toHaveBeenCalledWith("commons.channel.42");
    expect(listeners.has(EVENT_MESSAGE_SENT)).toBe(true);
    expect(listeners.has(EVENT_MESSAGE_UPDATED)).toBe(true);
    expect(listeners.has(EVENT_REACTION_UPDATED)).toBe(true);

    const msg = {
      id: 101,
      channel_id: 42,
      user_id: 7,
      parent_id: null,
      body: "Hello tumor board",
      created_at: new Date().toISOString(),
    } as unknown as Message;

    act(() => {
      listeners.get(EVENT_MESSAGE_SENT)?.({ message: msg });
    });

    expect(qc.getQueryData<Message[]>(["commons-messages", "general"])).toEqual([msg]);

    // Live reply appends to RepliesPage cache while preserving meta
    qc.setQueryData(["commons-messages", "general", "replies", 101], {
      data: [],
      meta: { has_more: true, next_before_id: 99 },
    });
    const reply = {
      id: 102,
      channel_id: 42,
      user_id: 8,
      parent_id: 101,
      body: "Live thread reply",
      created_at: new Date().toISOString(),
    } as unknown as Message;

    act(() => {
      listeners.get(EVENT_MESSAGE_SENT)?.({ message: reply });
    });

    expect(
      qc.getQueryData(["commons-messages", "general", "replies", 101]),
    ).toEqual({
      data: [reply],
      meta: { has_more: true, next_before_id: 99 },
    });

    unmount();
    expect(leaveMock).toHaveBeenCalledWith("commons.channel.42");
  });

  it("attaches presence reliably once Echo initializes after initial mount", () => {
    let hereCb: ((users: PresenceUser[]) => void) | undefined;
    let joiningCb: ((user: PresenceUser) => void) | undefined;
    let leavingCb: ((user: PresenceUser) => void) | undefined;
    const leaveMock = vi.fn();
    const joinChannelMock = {
      here: vi.fn((cb: (users: PresenceUser[]) => void) => {
        hereCb = cb;
        return joinChannelMock;
      }),
      joining: vi.fn((cb: (user: PresenceUser) => void) => {
        joiningCb = cb;
        return joinChannelMock;
      }),
      leaving: vi.fn((cb: (user: PresenceUser) => void) => {
        leavingCb = cb;
        return joinChannelMock;
      }),
    };
    const fakeEcho = {
      join: vi.fn(() => joinChannelMock),
      leave: leaveMock,
    };

    const statusSpy = vi
      .spyOn(useRealtimeMod, "useRealtimeStatus")
      .mockReturnValue("disabled");

    // Mount while Reverb/Echo is not yet initialized
    const { result, rerender, unmount } = renderHook(() => usePresence());
    expect(result.current).toEqual([]);
    expect(fakeEcho.join).not.toHaveBeenCalled();

    // Echo initializes after mount
    setEcho(fakeEcho as unknown as ReturnType<typeof getEcho>);
    statusSpy.mockReturnValue("connected");
    rerender();

    expect(fakeEcho.join).toHaveBeenCalledWith("commons.online");

    act(() => {
      hereCb?.([{ id: 1, name: "Dr. Alice" }]);
    });
    expect(result.current).toEqual([{ id: 1, name: "Dr. Alice" }]);

    act(() => {
      joiningCb?.({ id: 2, name: "Dr. Bob" });
    });
    expect(result.current).toHaveLength(2);

    act(() => {
      leavingCb?.({ id: 1, name: "Dr. Alice" });
    });
    expect(result.current).toEqual([{ id: 2, name: "Dr. Bob" }]);

    unmount();
    expect(leaveMock).toHaveBeenCalledWith("commons.online");
  });

  it("refetches and merges latest channel messages and active replies on .subscribed() ACK and reconnect without dropping older loaded pages", async () => {
    const subscribedCbs: Array<() => void> = [];
    const leaveMock = vi.fn();
    const channelMock = {
      listen: vi.fn(() => channelMock),
      subscribed: vi.fn((cb: () => void) => {
        subscribedCbs.push(cb);
        return channelMock;
      }),
    };
    const fakeEcho = {
      private: vi.fn(() => channelMock),
      leave: leaveMock,
    };

    const statusSpy = vi
      .spyOn(useRealtimeMod, "useRealtimeStatus")
      .mockReturnValue("connecting");
    setEcho(fakeEcho as unknown as ReturnType<typeof getEcho>);

    const oldMsg = {
      id: 10,
      channel_id: 42,
      user_id: 1,
      parent_id: null,
      body: "Older loaded message",
      created_at: "2026-12-29T09:00:00Z",
    } as unknown as Message;
    const initialMsg = {
      id: 20,
      channel_id: 42,
      user_id: 1,
      parent_id: null,
      body: "Initial fetch message",
      created_at: "2026-12-29T09:10:00Z",
    } as unknown as Message;
    const missedBeforeAck = {
      id: 21,
      channel_id: 42,
      user_id: 2,
      parent_id: null,
      body: "Sent between initial fetch and subscription ACK",
      created_at: "2026-12-29T09:11:00Z",
    } as unknown as Message;
    const missedDuringDisconnect = {
      id: 22,
      channel_id: 42,
      user_id: 3,
      parent_id: null,
      body: "Sent during socket disconnect",
      created_at: "2026-12-29T09:12:00Z",
    } as unknown as Message;

    const olderReply = {
      id: 100,
      channel_id: 42,
      user_id: 1,
      parent_id: 20,
      body: "Older loaded reply",
      created_at: "2026-12-29T09:10:10Z",
    } as unknown as Message;
    const missedReply = {
      id: 105,
      channel_id: 42,
      user_id: 2,
      parent_id: 20,
      body: "Reply missed before ACK",
      created_at: "2026-12-29T09:11:10Z",
    } as unknown as Message;

    const fetchMessagesSpy = vi
      .spyOn(messagesApi, "fetchMessages")
      .mockResolvedValueOnce([missedBeforeAck, initialMsg])
      .mockResolvedValueOnce([missedDuringDisconnect, missedBeforeAck, initialMsg]);

    const fetchRepliesSpy = vi
      .spyOn(messagesApi, "fetchReplies")
      .mockResolvedValue({
        data: [missedReply],
        meta: { has_more: true, next_before_id: 105 },
      });

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    // Pre-seed cache with an already-loaded older channel message + older reply page
    qc.setQueryData<Message[]>(["commons-messages", "general"], [initialMsg, oldMsg]);
    qc.setQueryData<messagesApi.RepliesPage>(
      ["commons-messages", "general", "replies", 20],
      {
        data: [olderReply],
        meta: { has_more: false, next_before_id: null },
      },
    );

    // Mount active reply observer alongside channel subscription
    const { rerender, unmount } = renderHook(
      () => {
        useChannelSubscription(42, "general");
        useQuery({
          queryKey: ["commons-messages", "general", "replies", 20],
          queryFn: () =>
            Promise.resolve({
              data: [olderReply],
              meta: { has_more: false, next_before_id: null },
            }),
          staleTime: Infinity,
        });
      },
      { wrapper: createWrapper(qc) },
    );

    expect(fakeEcho.private).toHaveBeenCalledTimes(1);
    expect(subscribedCbs).toHaveLength(1);

    // Transition connecting -> connected should NOT churn echo.leave / echo.private
    statusSpy.mockReturnValue("connected");
    rerender();
    expect(leaveMock).not.toHaveBeenCalled();
    expect(fakeEcho.private).toHaveBeenCalledTimes(1);

    // Fire channel subscription ACK
    act(() => {
      subscribedCbs[0]?.();
    });

    await waitFor(() => {
      expect(fetchMessagesSpy).toHaveBeenCalledTimes(1);
      expect(fetchRepliesSpy).toHaveBeenCalledWith("general", 20);
      expect(
        qc.getQueryData<Message[]>(["commons-messages", "general"])?.map((m) => m.id),
      ).toEqual([21, 20, 10]);
      expect(
        qc.getQueryData<messagesApi.RepliesPage>([
          "commons-messages",
          "general",
          "replies",
          20,
        ]),
      ).toEqual({
        data: [olderReply, missedReply],
        meta: { has_more: false, next_before_id: null },
      });
    });

    // Simulate disconnect -> reconnect catch-up
    statusSpy.mockReturnValue("disconnected");
    rerender();
    statusSpy.mockReturnValue("connected");
    rerender();

    await waitFor(() => {
      expect(fetchMessagesSpy).toHaveBeenCalledTimes(2);
      expect(
        qc.getQueryData<Message[]>(["commons-messages", "general"])?.map((m) => m.id),
      ).toEqual([22, 21, 20, 10]);
    });

    unmount();
    expect(leaveMock).toHaveBeenCalledWith("commons.channel.42");
  });

  it("does not churn leave/join on connecting -> connected across multi-subscribers, ignores stale callbacks after teardown, and recovers membership on reconnect", async () => {
    vi.useFakeTimers();
    const sessions: Array<{
      here?: (users: PresenceUser[]) => void;
      joining?: (user: PresenceUser) => void;
      leaving?: (user: PresenceUser) => void;
    }> = [];
    const leaveMock = vi.fn();
    const fakeEcho = {
      join: vi.fn(() => {
        const session: {
          here?: (users: PresenceUser[]) => void;
          joining?: (user: PresenceUser) => void;
          leaving?: (user: PresenceUser) => void;
        } = {};
        sessions.push(session);
        const channelMock = {
          here: vi.fn((cb: (users: PresenceUser[]) => void) => {
            session.here = cb;
            return channelMock;
          }),
          joining: vi.fn((cb: (user: PresenceUser) => void) => {
            session.joining = cb;
            return channelMock;
          }),
          leaving: vi.fn((cb: (user: PresenceUser) => void) => {
            session.leaving = cb;
            return channelMock;
          }),
        };
        return channelMock;
      }),
      leave: leaveMock,
    };

    const statusSpy = vi
      .spyOn(useRealtimeMod, "useRealtimeStatus")
      .mockReturnValue("connecting");
    setEcho(fakeEcho as unknown as ReturnType<typeof getEcho>);

    // Mount both DashboardLayout (useGlobalPresence) and CommonsLayout (usePresence)
    const globalHook = renderHook(() => useGlobalPresence());
    const commonsHook = renderHook(() => usePresence());

    expect(fakeEcho.join).toHaveBeenCalledTimes(1);
    expect(leaveMock).not.toHaveBeenCalled();

    // Transition connecting -> connected must NOT leave or re-join
    statusSpy.mockReturnValue("connected");
    globalHook.rerender();
    commonsHook.rerender();

    expect(fakeEcho.join).toHaveBeenCalledTimes(1);
    expect(leaveMock).not.toHaveBeenCalled();

    // Initial here snapshot deduplicates duplicate IDs (e.g. multiple tabs for same reviewer)
    act(() => {
      sessions[0].here?.([
        { id: 1, name: "Aurora Admin" },
        { id: 2, name: "Dr. Reviewer" },
        { id: 2, name: "Dr. Reviewer" },
      ]);
    });
    expect(commonsHook.result.current).toEqual([
      { id: 1, name: "Aurora Admin" },
      { id: 2, name: "Dr. Reviewer" },
    ]);

    // Unmounting CommonsLayout keeps channel joined because DashboardLayout still subscribes
    commonsHook.unmount();
    expect(leaveMock).not.toHaveBeenCalled();

    // Re-mounting CommonsLayout sees existing presence without an extra join
    const commonsHook2 = renderHook(() => usePresence());
    expect(fakeEcho.join).toHaveBeenCalledTimes(1);
    expect(commonsHook2.result.current).toHaveLength(2);

    // Disconnect -> reconnect where Pusher auto-resubscribes and fires .here() cleanly
    statusSpy.mockReturnValue("disconnected");
    globalHook.rerender();
    commonsHook2.rerender();
    statusSpy.mockReturnValue("connected");
    globalHook.rerender();
    commonsHook2.rerender();

    act(() => {
      sessions[0].here?.([{ id: 1, name: "Aurora Admin" }]);
    });
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    // No redundant leave/join when .here() already refreshed membership
    expect(fakeEcho.join).toHaveBeenCalledTimes(1);
    expect(leaveMock).not.toHaveBeenCalled();
    expect(commonsHook2.result.current).toEqual([{ id: 1, name: "Aurora Admin" }]);

    // Disconnect -> reconnect where .here() does NOT fire -> safeguard cleanly re-joins
    statusSpy.mockReturnValue("disconnected");
    globalHook.rerender();
    commonsHook2.rerender();
    statusSpy.mockReturnValue("connected");
    globalHook.rerender();
    commonsHook2.rerender();

    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(leaveMock).toHaveBeenCalledTimes(1);
    expect(fakeEcho.join).toHaveBeenCalledTimes(2);

    // Stale callback from session 0 is ignored after re-join
    act(() => {
      sessions[0].here?.([{ id: 999, name: "Stale Ghost" }]);
      sessions[0].joining?.({ id: 998, name: "Stale Joiner" });
    });
    expect(commonsHook2.result.current).toEqual([{ id: 1, name: "Aurora Admin" }]);

    // Fresh session 1 snapshot updates membership
    act(() => {
      sessions[1].here?.([
        { id: 1, name: "Aurora Admin" },
        { id: 2, name: "Dr. Reviewer" },
      ]);
    });
    expect(commonsHook2.result.current).toHaveLength(2);

    // Unmounting all subscribers leaves once and blocks late callbacks from session 1
    commonsHook2.unmount();
    expect(leaveMock).toHaveBeenCalledTimes(1);
    globalHook.unmount();
    expect(leaveMock).toHaveBeenCalledTimes(2);

    act(() => {
      sessions[1].here?.([{ id: 1, name: "Late After Teardown" }]);
      sessions[1].joining?.({ id: 2, name: "Late Joiner" });
    });
    const freshAfterTeardown = renderHook(() => usePresence());
    // Still clean before new here arrives
    expect(freshAfterTeardown.result.current).toEqual([]);
    freshAfterTeardown.unmount();

    vi.useRealTimers();
  });
});
