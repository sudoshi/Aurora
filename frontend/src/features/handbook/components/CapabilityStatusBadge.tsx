import { Badge } from "@/components/ui/Badge";
import type { CapabilityStatus } from "../content";
import { STATUS_TEXT } from "../status";

export function CapabilityStatusBadge({ status }: { status: CapabilityStatus }) {
  const variant = status === "available" ? "success" : status === "limited" ? "warning" : "inactive";
  return <Badge variant={variant}><span title={STATUS_TEXT[status].meaning}>{STATUS_TEXT[status].label}</span></Badge>;
}
