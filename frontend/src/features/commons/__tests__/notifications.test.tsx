import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { localIso, route } from "@/test/api";
import { createMockUser } from "@/test/factories";
import { renderWithProviders, resetStores } from "@/test/utils";
import { Where } from "@/test/Where";
import { ToastContainer } from "@/components/ui/Toast";
import { setEcho, type getEcho } from "@/lib/echo";
import * as realtime from "@/lib/useRealtime";
import { useAuthStore } from "@/stores/authStore";
import { NotificationBell } from "../components/sidebar/NotificationBell";
import { useNotificationListener } from "../hooks/useNotificationListener";
import { useTypingIndicator } from "../hooks/useTypingIndicator";
import type { CommonsNotification } from "../types";

const notification = (id: number, overrides: Partial<CommonsNotification> = {}): CommonsNotification => ({
  id, user_id: 1, type: "mention", title: `Title ${id}`, body: null, channel_id: 2, message_id: 40 + id, actor_id: 2, read_at: null,
  created_at: localIso(2026, 3, 3, 9, 30), actor: { id: 2, name: "Bea Holt" }, channel: { id: 2, slug: "labs", name: "Labs" }, ...overrides,
});

type Handler = (event: unknown) => void;

/** A stand-in for the socket client, which jsdom cannot open. */
function fakeEcho() {
  const handlers = new Map<string, Handler>();
  const channel = {
    listen: (event: string, handler: Handler) => { handlers.set(event, handler); return channel; },
    listenForWhisper: (event: string, handler: Handler) => { handlers.set(`whisper:${event}`, handler); return channel; },
    stopListeningForWhisper: vi.fn((event: string) => { handlers.delete(`whisper:${event}`); }),
    whisper: vi.fn(),
  };
  const echo = { private: vi.fn(() => channel), leave: vi.fn() };
  setEcho(echo as unknown as ReturnType<typeof getEcho>);
  return { echo, channel, emit: (event: string, payload: unknown = {}) => act(() => handlers.get(event)?.(payload)), handlers };
}

function Listener() {
  useNotificationListener();
  return <><NotificationBell /><ToastContainer /><Where /></>;
}

describe("Notifications", () => {
  let stored: CommonsNotification[];
  beforeEach(() => {
    stored = [notification(1), notification(2, { read_at: localIso(2026, 3, 4), channel: null })];
    useAuthStore.setState({ user: createMockUser({ id: 1 }) });
    vi.spyOn(realtime, "useRealtimeStatus").mockReturnValue("connected");
    route("get", "/api/commons/notifications", () => HttpResponse.json({ data: stored }));
    route("get", "/api/commons/notifications/unread-count", () => HttpResponse.json({ data: { count: 12 } }));
  });
  afterEach(() => { resetStores(); vi.restoreAllMocks(); setEcho(null); });

  it("adds a pushed notification to the bell and links its toast to the message", async () => {
    const user = userEvent.setup();
    const { echo, emit } = fakeEcho();
    route("get", "/api/commons/notifications/unread-count", () => HttpResponse.json({ data: { count: 1 } }));
    const { unmount } = renderWithProviders(<Listener />);
    expect(echo.private).toHaveBeenCalledWith("App.Models.User.1");
    await screen.findByRole("button", { name: "Notifications, 1 unread" });
    emit(".NotificationSent", { notification: notification(3, { type: "thread_reply" }) });
    expect(await screen.findByRole("button", { name: "Notifications, 2 unread" })).toBeInTheDocument();
    const text = screen.getByText("Bea Holt replied to your message");
    await user.click(within(text.parentElement as HTMLElement).getByRole("button", { name: "View" }));
    expect(screen.getByLabelText("Address")).toHaveTextContent("/commons/labs?highlight=43");
    unmount();
    expect(echo.leave).toHaveBeenCalledWith("App.Models.User.1");
  });

  it("falls back to the title when no person caused the notification", async () => {
    const { emit } = fakeEcho();
    renderWithProviders(<Listener />);
    await screen.findByRole("button", { name: "Notifications, 9+ unread" });
    emit(".NotificationSent", { notification: notification(4, { actor: null, channel: null, title: "Archive finished" }) });
    const text = await screen.findByText("Archive finished");
    expect(within(text.parentElement as HTMLElement).queryByRole("button", { name: "View" })).not.toBeInTheDocument();
  });

  it("does not subscribe while realtime is switched off", () => {
    vi.mocked(realtime.useRealtimeStatus).mockReturnValue("disabled");
    const { echo } = fakeEcho();
    renderWithProviders(<Listener />);
    expect(echo.private).not.toHaveBeenCalled();
  });

  it("marks an opened notification read and goes to its message", async () => {
    const user = userEvent.setup();
    const marks = route("post", "/api/commons/notifications/mark-read", () => { stored = stored.map((item) => ({ ...item, read_at: localIso(2026, 3, 5) })); return HttpResponse.json({ data: { updated: 1 } }); });
    renderWithProviders(<><NotificationBell /><Where /></>);
    await user.click(await screen.findByRole("button", { name: "Notifications, 9+ unread" }));
    await user.click(await screen.findByRole("button", { name: /Title 1/ }));
    expect(screen.getByLabelText("Address")).toHaveTextContent("/commons/labs?highlight=41");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(marks.map(({ body }) => body)).toEqual([{ ids: [1] }]));
    await user.click(screen.getByRole("button", { name: /^Notifications/ }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Mark all read" })).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /Title 2/ }));
    expect(marks).toHaveLength(1);
  });

  it("marks everything read at once", async () => {
    const user = userEvent.setup();
    const marks = route("post", "/api/commons/notifications/mark-read", () => HttpResponse.json({ data: { updated: 1 } }));
    renderWithProviders(<NotificationBell />);
    await user.click(await screen.findByRole("button", { name: /^Notifications/ }));
    await user.click(await screen.findByRole("button", { name: "Mark all read" }));
    await waitFor(() => expect(marks[0]?.body).toEqual({ ids: null }));
  });
});

describe("Typing indicator", () => {
  function Typing() {
    const { isTyping, sendTypingWhisper } = useTypingIndicator(6);
    return <><p>{isTyping ? "typing" : "quiet"}</p><button type="button" onClick={sendTypingWhisper}>key</button></>;
  }
  beforeEach(() => { vi.useFakeTimers(); vi.spyOn(realtime, "useRealtimeStatus").mockReturnValue("connected"); });
  afterEach(() => { resetStores(); vi.useRealTimers(); vi.restoreAllMocks(); setEcho(null); });

  it("stays on for three seconds after the last whisper", () => {
    const { emit } = fakeEcho();
    renderWithProviders(<Typing />);
    emit("whisper:typing");
    act(() => { vi.advanceTimersByTime(2000); });
    emit("whisper:typing");
    act(() => { vi.advanceTimersByTime(2000); });
    expect(screen.getByText("typing")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByText("quiet")).toBeInTheDocument();
  });

  it("whispers at most once in three seconds and leaves the shared channel open", () => {
    const { echo, channel } = fakeEcho();
    const { unmount } = renderWithProviders(<Typing />);
    const press = () => act(() => screen.getByRole("button", { name: "key" }).click());
    press(); press();
    expect(channel.whisper).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3000);
    press();
    expect(channel.whisper).toHaveBeenCalledTimes(2);
    unmount();
    expect(channel.stopListeningForWhisper).toHaveBeenCalledWith("typing");
    expect(echo.leave).not.toHaveBeenCalled();
  });
});
