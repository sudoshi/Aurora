import { AlertTriangle } from "lucide-react";

interface EvidenceBadgeProps {
  evidenceLevel: string;
  source?: string | null;
  lastVerifiedAt?: string | null;
}

const STALE_AFTER_MS = 30 * 86_400_000;

function isStale(lastVerifiedAt: string | null | undefined): boolean {
  return !lastVerifiedAt || Date.now() - new Date(lastVerifiedAt).getTime() > STALE_AFTER_MS;
}

/** Evidence level and where it comes from. Source names are proper nouns, so they are spelt out. */
const SOURCES: Record<string, string> = { oncokb: "OncoKB", nccn: "NCCN", fda: "FDA", pharmgkb: "PharmGKB", manual: "Entered by hand" };

export function EvidenceBadge({ evidenceLevel, source, lastVerifiedAt }: EvidenceBadgeProps) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="badge">Level {evidenceLevel}</span>
      {source && <span className="row-meta">{SOURCES[source] ?? source}</span>}
      {isStale(lastVerifiedAt) && (
        <span title="Evidence not verified in >30 days" className="text-[var(--warning)]">
          <AlertTriangle size={14} role="img" aria-label="Evidence not verified in over 30 days" />
        </span>
      )}
    </span>
  );
}
