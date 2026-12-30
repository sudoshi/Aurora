import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { RATINGS } from "../lib/similarity";
import type { ClinicianRating } from "../types";

const TONES: Record<ClinicianRating, BadgeVariant> = { excellent: "success", good: "success", mixed: "warning", poor: "critical", failure: "critical" };

export function OutcomeBadge({ rating }: { rating: ClinicianRating | null }) {
  if (!rating) return <Badge variant="inactive">Outcome not assessed</Badge>;
  return <Badge variant={TONES[rating]}>{RATINGS.find((r) => r.value === rating)?.label} outcome</Badge>;
}
