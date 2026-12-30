import { Sparkles } from "lucide-react";
import { formatDateTime } from "@/lib/dates";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import { useGenomicBriefing } from "../hooks/useGenomics";
import type { GenomicBriefingRequest } from "../types";

interface GenomicBriefingProps {
  briefingData: GenomicBriefingRequest;
  disabledReason?: string | null;
}

/** Abby's summary of the recorded variants. It is written only when asked for. */
export function GenomicBriefing({ briefingData, disabledReason }: GenomicBriefingProps) {
  const request = useGenomicBriefing();
  const reason = isSyntheticBeta() ? "AI genomic briefing is disabled in the synthetic preview environment." : disabledReason ?? null;
  const hasVariants = briefingData.variants.length > 0;
  const disabled = request.isPending || reason !== null || !hasVariants;
  const briefing = request.data && !request.data.error ? request.data : null;
  const error = request.data?.error ?? (request.isError ? "Unable to generate the genomic briefing right now. Try again." : null);
  const generate = () => request.mutate(briefingData);

  return (
    <section>
      <div className="section-head">
        <h3 className="section-title">Abby's genomic briefing</h3>
        <button type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={generate}>
          <Sparkles size={14} className="text-[var(--accent)]" aria-hidden="true" />
          {request.isPending ? "Generating" : briefing ? "Regenerate" : "Generate briefing"}
        </button>
      </div>
      {reason ? <p role="note" className="row-meta">{reason}</p>
        : request.isPending ? <p role="status" className="row-meta">Abby is reading the recorded variants.</p>
        : error ? (
          <div role="alert" className="flex flex-wrap items-center gap-3">
            <span>{error}</span>
            <button type="button" className="btn btn-ghost btn-sm" disabled={disabled} onClick={generate}>Retry</button>
          </div>
        )
        : briefing ? (
          <div className="ai-bubble-model">
            <p className="whitespace-pre-wrap">{briefing.briefing}</p>
            <p className="row-meta">
              Written by Abby{briefing.generated_at ? ` on ${formatDateTime(briefing.generated_at)}` : ""} from {briefing.actionable_count} of {briefing.variant_count} variants. For research use.
            </p>
          </div>
        )
        : <p className="row-meta">{hasVariants
          ? `Abby summarizes the ${briefingData.variants.length} recorded pathogenic or oncogenic ${briefingData.variants.length === 1 ? "variant" : "variants"} with the treatment history.`
          : "No recorded pathogenic or oncogenic variants available for briefing."}</p>}
    </section>
  );
}
