import { getSignificanceBadge } from "../utils/variantClassification";

/** A recorded clinical significance: the words stay ink, the mark carries the colour. */
export function Call({ value }: { value: string | null | undefined }) {
  const badge = getSignificanceBadge(value);
  if (!badge) return <span className="call call-none">Unclassified</span>;
  return <span className={`call call-${badge.tone}`}>{badge.label}</span>;
}
