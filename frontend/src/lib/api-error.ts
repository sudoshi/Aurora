import { isAxiosError } from "axios";

/** The API's own message for a rejected request, or a safe fallback. */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!isAxiosError<{ message?: string; errors?: Record<string, string[]> }>(error)) return fallback;
  const status = error.response?.status ?? 0;
  if (status < 400 || status >= 500) return fallback;
  const body = error.response?.data;
  return Object.values(body?.errors ?? {})[0]?.[0] ?? body?.message ?? fallback;
}
