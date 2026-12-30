import { formatDateTime } from "@/lib/dates";
import type { SystemHealthService } from "./api/adminApi";

const STATUS_LABELS: Record<SystemHealthService["status"], string> = {
  healthy: "Running",
  degraded: "Limited",
  down: "Down",
  unknown: "No data yet",
};

/** A data feed is up to date rather than running. */
export const statusLabel = ({ key, status }: SystemHealthService) => (status === "healthy" && key.endsWith("_sync") ? "Up to date" : STATUS_LABELS[status]);

export const needsAttention = ({ status }: SystemHealthService) => status === "degraded" || status === "down";

/** The server's message, except for syncs, where it gives the age as a raw fraction of a day. */
export function serviceMessage({ message, details }: SystemHealthService): string {
  const { last_sync: lastSync, count } = details ?? {};
  if (typeof lastSync !== "string") return message;
  return `Last synced ${formatDateTime(lastSync)}${typeof count === "number" ? `, ${count.toLocaleString("en-US")} records` : ""}`;
}
