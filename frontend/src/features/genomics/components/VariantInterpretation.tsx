import { Sparkles } from "lucide-react";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import { useVariantInterpretation } from "../hooks/useGenomics";
import type { GenomicVariant } from "../types";
import { getVariantIdentifierForAi } from "../utils/variantClassification";

/** Abby's reading of one variant, asked for explicitly. */
export function VariantInterpretation({ variant }: { variant: GenomicVariant }) {
  const interpret = useVariantInterpretation();
  if (isSyntheticBeta()) {
    return <p className="row-meta">AI variant interpretation is disabled in the synthetic preview environment.</p>;
  }
  const result = interpret.data?.interpretation;
  const error = interpret.data?.error ?? (interpret.isError ? "Unable to interpret this variant right now." : null);
  return (
    <div>
      {result && (
        <div className="ai-bubble-model mb-3">
          <p>{result.clinical_significance}</p>
          {result.targeted_therapies.length > 0 && <p>Reference drugs: {result.targeted_therapies.join(", ")}</p>}
          {result.references.length > 0 && <p className="row-meta">Sources: {result.references.join("; ")}</p>}
          <p className="row-meta">Written by Abby. Check it against the sources before use.</p>
        </div>
      )}
      {error && <p className="form-error mb-2" role="alert">{error}</p>}
      <button type="button" className="btn btn-secondary btn-sm" disabled={interpret.isPending}
        onClick={() => interpret.mutate({ gene: variant.gene_symbol ?? variant.gene ?? "Unknown", variant: getVariantIdentifierForAi(variant) })}>
        <Sparkles size={14} className="text-[var(--accent)]" aria-hidden="true" />
        {interpret.isPending ? "Interpreting" : result ? "Ask Abby again" : "Ask Abby to interpret"}
      </button>
    </div>
  );
}
