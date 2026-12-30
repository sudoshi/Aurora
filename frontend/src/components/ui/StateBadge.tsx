import { Badge } from "./Badge";
import { toneOf } from "@/config/clinical";
import { humanize } from "@/lib/dates";

/** A status, urgency or severity in words, coloured only when it needs attention. */
export function StateBadge({ value, label }: { value: string | null | undefined; label?: string }) {
  if (!value) return null;
  return <Badge variant={toneOf(value)}>{label ?? humanize(value)}</Badge>;
}
