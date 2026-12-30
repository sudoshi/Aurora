import { act, render, screen } from "@testing-library/react";
import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThrottleNotice } from "@/components/layout/ThrottleNotice";
import { useThrottleStore } from "@/stores/throttleStore";
import { retryDelay, shouldRetry, throttledFor } from "../throttle";

function failure(status: number, headers: Record<string, string> = {}): AxiosError {
  const config = { headers: new AxiosHeaders() };
  const response: AxiosResponse = { status, statusText: "", data: {}, headers, config };
  return new AxiosError("failed", undefined, config, undefined, response);
}

describe("throttled requests", () => {
  beforeEach(() => { vi.useFakeTimers(); useThrottleStore.getState().clear(); });
  afterEach(() => vi.useRealTimers());

  it("reads the wait from Retry-After and never waits more than a minute", () => {
    expect(throttledFor(failure(429, { "retry-after": "12" }))).toBe(12);
    expect(throttledFor(failure(429, { "retry-after": "900" }))).toBe(60);
    expect(throttledFor(failure(429))).toBe(60);
    expect(throttledFor(failure(500, { "retry-after": "12" }))).toBeNull();
    expect(throttledFor(new Error("offline"))).toBeNull();
  });

  it("retries a throttled read three times and any other failure once", () => {
    expect([0, 1, 2, 3].map((n) => shouldRetry(n, failure(429)))).toEqual([true, true, true, false]);
    expect([0, 1].map((n) => shouldRetry(n, failure(404)))).toEqual([true, false]);
  });

  it("explains the wait until requests resume, and stays silent for other failures", () => {
    render(<ThrottleNotice />);
    act(() => { expect(retryDelay(0, failure(500))).toBe(1000); });
    expect(screen.queryByRole("status")).toBeNull();

    act(() => { expect(retryDelay(0, failure(429, { "retry-after": "12" }))).toBe(13_000); });
    expect(screen.getByRole("status")).toHaveTextContent("Too many requests");
    act(() => { vi.advanceTimersByTime(12_000); });
    expect(screen.getByRole("status")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(screen.queryByRole("status")).toBeNull();
  });
});
