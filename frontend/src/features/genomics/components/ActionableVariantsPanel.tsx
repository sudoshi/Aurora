import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { GeneDrugInteraction, GenomicVariant, PatientVariantSummary, VariantDrugCorrelation } from "../types";
import { formatVariantAlteration, getVariantSignificance, isPathogenicOrLikelyPathogenic, isUncertainSignificance } from "../utils/variantClassification";
import { ActionableVariantCard } from "./ActionableVariantCard";
import { Call } from "./Call";

interface ActionableVariantsPanelProps {
  variants?: GenomicVariant[];
  summary?: PatientVariantSummary;
  interactions: GeneDrugInteraction[];
  correlations: VariantDrugCorrelation[];
  patientId: number;
  allVariantsHref?: string;
}

function TruncationNote({ shown, total, kind, href }: { shown: number; total: number; kind: string; href: string }) {
  return (
    <p role="note" className="row-meta mb-3">
      Showing newest {shown} of {total} recorded {kind} variants. <a className="link" href={href}>View all in the All variants table</a>
    </p>
  );
}

export function ActionableVariantsPanel({ variants = [], summary, interactions, correlations, patientId, allVariantsHref = "#all-variants-table" }: ActionableVariantsPanelProps) {
  const [showUncertain, setShowUncertain] = useState(false);
  const pathogenic = (summary?.pathogenic ?? variants).filter((v) => isPathogenicOrLikelyPathogenic(getVariantSignificance(v)));
  const uncertain = (summary?.uncertain ?? variants).filter((v) => isUncertainSignificance(getVariantSignificance(v)));
  const pathogenicCount = summary?.pathogenic_count ?? pathogenic.length;
  const uncertainCount = summary?.uncertain_count ?? uncertain.length;

  if (!summary && pathogenic.length === 0 && uncertain.length === 0) return null;

  return (
    <div className="stack">
      {summary && (
        <section>
          <div className="section-head">
            <h3 className="section-title">Recorded classifications ({summary.total_variant_count} total)</h3>
            <a className="section-action" href={allVariantsHref}>All variants table</a>
          </div>
          <div className="figures">
            {([["Pathogenic or oncogenic", summary.pathogenic_count], ["Uncertain", summary.uncertain_count], ["Unclassified", summary.unclassified_count], ["Other", summary.other_count]] as const).map(([label, value]) => (
              <div key={label} className="figure"><span className="figure-value">{value}</span><span className="figure-label">{label}</span></div>
            ))}
          </div>
        </section>
      )}

      {pathogenicCount > 0 && (
        <section>
          <div className="section-head">
            <h3 className="section-title">Pathogenic or oncogenic <span className="tab-count">({pathogenicCount})</span></h3>
            <span className="section-note">Includes likely. As recorded. Confirm before acting.</span>
          </div>
          {summary?.pathogenic_truncated && <TruncationNote shown={pathogenic.length} total={pathogenicCount} kind="pathogenic or oncogenic" href={allVariantsHref} />}
          <div className="stack">
            {pathogenic.map((v) => <ActionableVariantCard key={v.id} variant={v} interactions={interactions} correlations={correlations} patientId={patientId} />)}
          </div>
        </section>
      )}

      {uncertainCount > 0 && (
        <section>
          <div className="section-head">
            <h3 className="section-title">Uncertain significance <span className="tab-count">({uncertainCount})</span></h3>
            <button type="button" className="btn btn-ghost btn-sm" aria-expanded={showUncertain} onClick={() => setShowUncertain((v) => !v)}>
              {showUncertain ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />} {showUncertain ? "Hide" : "Show"}
            </button>
          </div>
          {summary?.uncertain_truncated && <TruncationNote shown={uncertain.length} total={uncertainCount} kind="uncertain" href={allVariantsHref} />}
          {showUncertain && (
            <ul className="rows panel panel-flush">
              {uncertain.map((v) => (
                <li key={v.id} className="row">
                  <span className="row-main"><span className="gene">{v.gene_symbol ?? v.gene ?? "Unknown"}</span> <span className="mono">{formatVariantAlteration(v)}</span></span>
                  <Call value={getVariantSignificance(v)} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
