import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { HttpResponse } from "msw";
import { route } from "@/test/api";
import { resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { getEcho, getRealtimeStatus, initEcho, subscribeRealtimeStatus, teardownEcho, type RealtimeStatus } from "../echo";
import { useRealtimeConnection, useRealtimeDegraded } from "../useRealtime";

interface Options { forceTLS: boolean; wsPort: number; authorizer: (channel: { name: string }) => { authorize: (id: string, done: (error: Error | null, data: unknown) => void) => void } }

/** Stands in for the socket client: jsdom has no server to connect to. */
const socket = vi.hoisted(() => ({ options: [] as unknown[], handlers: new Map<string, () => void>(), disconnect: vi.fn() }));
vi.mock("laravel-echo", () => ({
  default: class {
    connector = { pusher: { connection: { bind: (event: string, handler: () => void) => socket.handlers.set(event, handler) } } };
    disconnect = socket.disconnect;
    constructor(options: unknown) { socket.options.push(options); }
  },
}));

const emit = (event: string) => act(() => socket.handlers.get(event)?.());
const authorize = (channel: string) => new Promise<{ error: Error | null; data: unknown }>((resolve) => {
  (socket.options[0] as Options).authorizer({ name: channel }).authorize("1.2", (error, data) => resolve({ error, data }));
});

beforeEach(() => { vi.stubEnv("VITE_REVERB_APP_KEY", "synthetic-key"); });
afterEach(() => {
  teardownEcho();
  resetStores();
  vi.unstubAllEnvs();
  socket.options.length = 0;
  socket.handlers.clear();
  socket.disconnect.mockClear();
});

describe("Realtime connection", () => {
  it("stays off without a key", () => {
    vi.stubEnv("VITE_REVERB_APP_KEY", "");
    expect(initEcho()).toBeNull();
    expect(getRealtimeStatus()).toBe("disabled");
    expect(socket.options).toHaveLength(0);
  });

  it("connects once, reports each change, and stops reporting to those who left", () => {
    const first = initEcho();
    expect(initEcho()).toBe(first);
    expect(socket.options).toHaveLength(1);
    const seen: RealtimeStatus[] = [];
    const leave = subscribeRealtimeStatus((status) => seen.push(status));
    seen.length = 0;
    emit("connected");
    emit("disconnected");
    emit("failed");
    leave();
    emit("connected");
    expect(seen).toEqual(["connected", "disconnected", "unavailable"]);
    expect(getRealtimeStatus()).toBe("connected");
  });

  it("signs in to a private channel with the token of the moment", async () => {
    const posts = route("post", "/broadcasting/auth", (_, count) => (count === 1 ? HttpResponse.json({ auth: "signed" }) : new HttpResponse(null, { status: 403 })));
    const headers = vi.spyOn(globalThis, "fetch");
    useAuthStore.setState({ token: "first" });
    initEcho();
    useAuthStore.setState({ token: "second" });
    expect(await authorize("private-commons.1")).toEqual({ error: null, data: { auth: "signed" } });
    expect(posts[0].body).toEqual({ socket_id: "1.2", channel_name: "private-commons.1" });
    expect(headers.mock.calls[0][1]?.headers).toMatchObject({ Authorization: "Bearer second" });
    const refused = await authorize("private-commons.2");
    expect(refused.data).toBeNull();
    expect(refused.error?.message).toBe("auth 403");
    headers.mockRestore();
  });

  it("follows sign-in and sign-out, and counts only a lost connection as degraded", () => {
    useAuthStore.setState({ token: "t" });
    const { result } = renderHook(() => ({ status: useRealtimeConnection(), degraded: useRealtimeDegraded() }));
    expect(getEcho()).not.toBeNull();
    emit("connected");
    expect(result.current).toEqual({ status: "connected", degraded: false });
    emit("unavailable");
    expect(result.current.degraded).toBe(true);
    act(() => useAuthStore.setState({ token: null }));
    expect(socket.disconnect).toHaveBeenCalledOnce();
    expect(getEcho()).toBeNull();
    expect(result.current).toEqual({ status: "disabled", degraded: false });
  });
});
