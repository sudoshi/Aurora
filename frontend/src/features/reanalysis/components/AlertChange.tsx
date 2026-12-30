import { ArrowRight } from "lucide-react";
import { Call } from "@/features/genomics/components/Call";
import { BUCKET_LABEL, type KbChangeAlert } from "../types";

/** The classification before and after. */
export function AlertChange({ alert }: { alert: KbChangeAlert }) {
  return (
    <span className="call-change">
      <Call value={BUCKET_LABEL[alert.from_bucket] ?? alert.from_bucket} />
      <ArrowRight size={14} role="img" aria-label="changed to" />
      <Call value={BUCKET_LABEL[alert.to_bucket] ?? alert.to_bucket} />
    </span>
  );
}

/** Where the change comes from, with a link when the source gives one. */
export function AlertBasis({ alert }: { alert: KbChangeAlert }) {
  if (alert.source === "clingen_gdv") {
    return (
      <span className="row-meta">
        ClinGen reclassified the gene–disease validity{alert.evidence?.disease ? ` for ${alert.evidence.disease}` : ""}.{" "}
        {alert.evidence?.report_url && <a className="link" href={alert.evidence.report_url} target="_blank" rel="noreferrer">ClinGen report</a>}
      </span>
    );
  }
  return (
    <span className="row-meta">
      ClinVar reclassified the variant. Review stars went from {alert.from_stars} to {alert.to_stars}{alert.evidence?.review_status ? ` (${alert.evidence.review_status})` : ""}.{" "}
      {alert.clinvar_variation_id && alert.evidence?.variation_url && <a className="link" href={alert.evidence.variation_url} target="_blank" rel="noreferrer">ClinVar {alert.clinvar_variation_id}</a>}
    </span>
  );
}
