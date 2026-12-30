import { isAxiosError } from "axios";
import { useThrottleStore } from "@/stores/throttleStore";

const MAX_WAIT_SECONDS = 60;
const MAX_THROTTLED_RETRIES = 3;

/** Seconds the server asked us to wait, or null when it did not throttle the request. */
export function throttledFor(error: unknown): number | null {
  if (!isAxiosError(error) || error.response?.status !== 429) return null;
  const seconds = Number(error.response.headers["retry-after"]);
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, MAX_WAIT_SECONDS) : MAX_WAIT_SECONDS;
}

/** A throttled read is worth waiting for. Any other failure gets one more try. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  return failureCount < (throttledFor(error) === null ? 1 : MAX_THROTTLED_RETRIES);
}

export function retryDelay(_attempt: number, error: unknown): number {
  const seconds = throttledFor(error);
  if (seconds === null) return 1000;
  const wait = (seconds + 1) * 1000;
  useThrottleStore.getState().pause(wait);
  return wait;
}
