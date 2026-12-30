import { Trash2 } from "lucide-react";
import { humanize } from "@/lib/dates";
import type { AcmgCatalog, ClassificationCriterion } from "../types";

interface ClassificationCriteriaListProps {
  criteria: ClassificationCriterion[];
  catalog?: AcmgCatalog;
  onRemove?: (criterionId: number) => void;
  removing?: boolean;
}

export function ClassificationCriteriaList({ criteria, catalog, onRemove, removing }: ClassificationCriteriaListProps) {
  if (criteria.length === 0) {
    return <p className="row-meta">No criteria are applied, so the variant stays of uncertain significance.</p>;
  }

  return (
    <ul className="rows">
      {criteria.map((c) => (
        <li key={c.id} className={`criterion ${c.points > 0 ? "is-pathogenic" : c.points < 0 ? "is-benign" : ""}`}>
          <span className="criterion-code">{c.code}</span>
          <div>
            {catalog?.[c.code] && <span className="row-title">{catalog[c.code].description}</span>}
            <span className="row-meta">
              {humanize(c.applied_strength)}, {c.points > 0 ? `+${c.points}` : `${c.points}`.replace("-", "−")} {Math.abs(c.points) === 1 ? "point" : "points"}, {c.set_by === "auto" ? "set from evidence" : "added by a reviewer"}
            </span>
            {c.evidence_value && <span className="row-meta">Evidence: {c.evidence_value}</span>}
            {c.rationale && <span className="row-meta">Rationale: {c.rationale}</span>}
          </div>
          {onRemove && (
            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${c.code}`} disabled={removing} onClick={() => onRemove(c.id)}>
              <Trash2 size={15} aria-hidden="true" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
