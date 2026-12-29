import { Loader2 } from "lucide-react";
import { EvidenceBadge } from "./EvidenceBadge";
import { useVariantInterpretation } from "../hooks/useGenomics";
import type { GenomicVariant, GeneDrugInteraction } from "../types";
import { InlineActionMenu } from "@/features/patient-profile/components/InlineActionMenu";
import { VariantClassificationPanel } from "@/features/variant-classification/components/VariantClassificationPanel";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import {
  formatVariantAlteration,
  getVariantIdentifierForAi,
} from "../utils/variantClassification";

interface VariantExpandedRowProps {
  variant: GenomicVariant;
  interactions: GeneDrugInteraction[];
  patientId: number;
}

export function VariantExpandedRow({ variant, interactions, patientId }: VariantExpandedRowProps) {
  const interpretMutation = useVariantInterpretation();
  const syntheticBeta = isSyntheticBeta();
  const gene = variant.gene_symbol ?? variant.gene ?? "Unknown";
  const alteration = formatVariantAlteration(variant);

  const handleInterpret = () => {
    if (syntheticBeta || interpretMutation.isPending) return;
    interpretMutation.mutate({
      gene,
      variant: getVariantIdentifierForAi(variant),
    });
  };

  const geneInteractions = interactions.filter(
    (i) => i.gene.toUpperCase() === gene.toUpperCase(),
  );

  return (
    <div className="bg-[#10102A] border-t border-b border-[#1C1C48] px-6 py-4 space-y-4">
      {/* Variant details */}
      <div className="grid grid-cols-2 gap-4 text-xs">
        <div>
          <span className="text-[var(--text-muted)]">Gene:</span>{" "}
          <span className="text-[#E8ECF4] font-semibold">{gene}</span>
        </div>
        <div>
          <span className="text-[var(--text-muted)]">Alteration:</span>{" "}
          <span className="text-[#B4BAC8] font-mono">{alteration}</span>
        </div>
        <div>
          <span className="text-[var(--text-muted)]">Coordinates:</span>{" "}
          <span className="text-[#7A8298] font-mono">
            {variant.chromosome
              ? variant.position != null
                ? `Chr${variant.chromosome}:${variant.position}`
                : `Chr${variant.chromosome}`
              : "—"}
          </span>
        </div>
        <div>
          <span className="text-[var(--text-muted)]">Alleles:</span>{" "}
          <span className="text-[#7A8298] font-mono">
            {variant.reference_allele ?? "?"} → {variant.alternate_allele ?? "?"}
          </span>
        </div>
        <div>
          <span className="text-[var(--text-muted)]">AF:</span>{" "}
          <span className="text-[#7A8298]">
            {variant.allele_frequency != null ? `${(Number(variant.allele_frequency) * 100).toFixed(1)}%` : "—"}
          </span>
        </div>
        <div>
          <span className="text-[var(--text-muted)]">Quality:</span>{" "}
          <span className="text-[#7A8298]">
            {variant.quality ?? "—"} {variant.filter_status ? `(${variant.filter_status})` : ""}
          </span>
        </div>
        {variant.clinvar_disease && (
          <div className="col-span-2">
            <span className="text-[var(--text-muted)]">ClinVar Disease:</span>{" "}
            <span className="text-[#B4BAC8]">{variant.clinvar_disease}</span>
            {variant.clinvar_review_status && (
              <span className="ml-2 text-[10px] text-[var(--text-muted)]">({variant.clinvar_review_status})</span>
            )}
          </div>
        )}
      </div>

      {/* Reference gene-drug associations */}
      {geneInteractions.length > 0 && (
        <div>
          <h4 className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
            Reference Gene-Drug Associations (RUO)
          </h4>
          <div className="space-y-1">
            {geneInteractions.map((inter) => (
              <div key={inter.id} className="flex items-center justify-between rounded-md bg-[#16163A] px-3 py-1.5">
                <span className="text-xs text-[#E8ECF4]">{inter.drug}</span>
                <EvidenceBadge evidenceLevel={inter.evidence_level} source={inter.source} lastVerifiedAt={inter.last_verified_at} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AI Interpretation (explicit request only) */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-[10px] font-semibold uppercase tracking-wider text-[#A78BFA]">
            AI Interpretation (Advisory)
          </h4>
          {!syntheticBeta && (
            <button
              type="button"
              onClick={handleInterpret}
              disabled={interpretMutation.isPending}
              className="text-xs text-[#A78BFA] hover:text-[#C4B5FD] disabled:opacity-45 transition-colors"
            >
              {interpretMutation.data?.interpretation ? "Re-run AI Interpret" : "Run AI Interpret"}
            </button>
          )}
        </div>
        {syntheticBeta && (
          <p className="text-xs text-[var(--text-muted)]">
            AI variant interpretation is disabled in the synthetic preview environment.
          </p>
        )}
        {!syntheticBeta && interpretMutation.isPending && (
          <div className="flex items-center gap-2">
            <Loader2 size={12} className="animate-spin text-[#A78BFA]" aria-hidden="true" />
            <span className="text-xs text-[#7A8298]">Interpreting...</span>
          </div>
        )}
        {!syntheticBeta && interpretMutation.data?.interpretation && (
          <div className="text-xs text-[#B4BAC8] space-y-1">
            <p>{interpretMutation.data.interpretation.clinical_significance}</p>
            {interpretMutation.data.interpretation.targeted_therapies.length > 0 && (
              <p className="text-[#2DD4BF]">
                Reference drugs: {interpretMutation.data.interpretation.targeted_therapies.join(", ")}
              </p>
            )}
          </div>
        )}
        {!syntheticBeta && (interpretMutation.data?.error || interpretMutation.isError) && (
          <p className="text-xs text-[#F0607A]">
            {interpretMutation.data?.error ?? "Unable to interpret variant right now."}
          </p>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 pt-1">
        <InlineActionMenu
          recordRef={`genomic:${variant.id}`}
          domain="genomic"
          patientId={patientId}
          onDiscuss={() => {}}
        />
      </div>

      {/* ACMG Classification */}
      <div className="mt-3">
        <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">ACMG Classification</h4>
        <VariantClassificationPanel genomicVariantId={variant.id} />
      </div>
    </div>
  );
}
