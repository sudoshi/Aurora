import { useState } from "react";
import { ChevronDown, ChevronRight, ShieldQuestion, AlertTriangle, ArrowDown } from "lucide-react";
import { ActionableVariantCard } from "./ActionableVariantCard";
import type {
  GenomicVariant,
  PatientVariantSummary,
  GeneDrugInteraction,
  VariantDrugCorrelation,
  DrugExposure,
} from "../types";
import {
  formatVariantAlteration,
  getSignificanceBadge,
  getVariantSignificance,
  isPathogenicOrLikelyPathogenic,
  isUncertainSignificance,
} from "../utils/variantClassification";

interface ActionableVariantsPanelProps {
  variants?: GenomicVariant[];
  summary?: PatientVariantSummary;
  interactions: GeneDrugInteraction[];
  correlations: VariantDrugCorrelation[];
  drugExposures: DrugExposure[];
  patientId: number;
  allVariantsHref?: string;
}

export function ActionableVariantsPanel({
  variants = [],
  summary,
  interactions,
  correlations,
  drugExposures: _drugExposures,
  patientId,
  allVariantsHref = "#all-variants-table",
}: ActionableVariantsPanelProps) {
  const [vusExpanded, setVusExpanded] = useState(false);

  const pathogenic = summary
    ? summary.pathogenic.filter((v) =>
        isPathogenicOrLikelyPathogenic(getVariantSignificance(v)),
      )
    : variants.filter((v) =>
        isPathogenicOrLikelyPathogenic(getVariantSignificance(v)),
      );

  const vus = summary
    ? summary.uncertain.filter((v) =>
        isUncertainSignificance(getVariantSignificance(v)),
      )
    : variants.filter((v) =>
        isUncertainSignificance(getVariantSignificance(v)),
      );

  const pathogenicCount = summary ? summary.pathogenic_count : pathogenic.length;
  const uncertainCount = summary ? summary.uncertain_count : vus.length;
  const pathogenicTruncated = summary?.pathogenic_truncated ?? false;
  const uncertainTruncated = summary?.uncertain_truncated ?? false;

  if (!summary && pathogenic.length === 0 && vus.length === 0) return null;

  return (
    <div className="space-y-4">
      {/* Recorded classification counts overview */}
      {summary && (
        <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] px-4 py-3 flex items-center justify-between gap-3 flex-wrap text-xs">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="font-semibold text-[#E8ECF4]">
              Recorded Classifications ({summary.total_variant_count} total)
            </span>
            <span className="text-[#F0607A]">
              P / LP: <strong>{summary.pathogenic_count}</strong>
            </span>
            <span className="text-[#F59E0B]">
              VUS / Uncertain: <strong>{summary.uncertain_count}</strong>
            </span>
            <span className="text-[#9AA3BA]">
              Unclassified: <strong>{summary.unclassified_count}</strong>
            </span>
            <span className="text-[#9AA3BA]">
              Other: <strong>{summary.other_count}</strong>
            </span>
          </div>
          <a
            href={allVariantsHref}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#2DD4BF] hover:underline"
          >
            All Variants Table
            <ArrowDown size={12} aria-hidden="true" />
          </a>
        </div>
      )}

      {/* Recorded Pathogenic / Likely Pathogenic variants */}
      {pathogenicCount > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-sm font-semibold text-[#E8ECF4]">
              Recorded Pathogenic / Likely Pathogenic Variants
              <span className="ml-2 text-xs text-[#F0607A] font-normal">
                ({pathogenicCount})
              </span>
            </h3>
            <span className="text-[11px] text-[var(--text-muted)]">
              Recorded classifications only — verify clinical relevance before acting.
            </span>
          </div>

          {pathogenicTruncated && (
            <div
              role="note"
              className="flex items-center justify-between gap-3 flex-wrap rounded-md border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-2 text-xs text-[#FCD34D]"
            >
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle size={13} className="shrink-0" aria-hidden="true" />
                Showing newest {pathogenic.length} of {pathogenicCount} recorded Pathogenic / Likely Pathogenic variants.
              </span>
              <a
                href={allVariantsHref}
                className="font-semibold text-[#2DD4BF] hover:underline whitespace-nowrap"
              >
                View all in All Variants table
              </a>
            </div>
          )}

          {pathogenic.map((v) => (
            <ActionableVariantCard
              key={v.id}
              variant={v}
              interactions={interactions}
              correlations={correlations}
              patientId={patientId}
            />
          ))}
        </div>
      )}

      {/* Recorded VUS / Uncertain significance accordion */}
      {uncertainCount > 0 && (
        <div className="rounded-lg border border-[#1C1C48] bg-[#10102A]">
          <button
            type="button"
            onClick={() => setVusExpanded((p) => !p)}
            aria-expanded={vusExpanded}
            className="flex w-full items-center justify-between px-4 py-3 text-left"
          >
            <div className="flex items-center gap-2">
              <ShieldQuestion size={14} className="text-[#F59E0B]" aria-hidden="true" />
              <span className="text-sm font-medium text-[#B4BAC8]">
                Recorded Variants of Uncertain Significance
              </span>
              <span className="text-xs text-[var(--text-muted)]">({uncertainCount})</span>
            </div>
            {vusExpanded ? (
              <ChevronDown size={14} className="text-[var(--text-muted)]" aria-hidden="true" />
            ) : (
              <ChevronRight size={14} className="text-[var(--text-muted)]" aria-hidden="true" />
            )}
          </button>

          {uncertainTruncated && (
            <div
              role="note"
              className="mx-4 mb-3 flex items-center justify-between gap-3 flex-wrap rounded-md border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-2 text-xs text-[#FCD34D]"
            >
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle size={13} className="shrink-0" aria-hidden="true" />
                Showing newest {vus.length} of {uncertainCount} recorded VUS / Uncertain significance variants.
              </span>
              <a
                href={allVariantsHref}
                className="font-semibold text-[#2DD4BF] hover:underline whitespace-nowrap"
              >
                View all in All Variants table
              </a>
            </div>
          )}

          {vusExpanded && (
            <div className="border-t border-[#1C1C48] px-4 py-3 space-y-2">
              {vus.map((v) => {
                const sigBadge = getSignificanceBadge(getVariantSignificance(v));
                return (
                  <div
                    key={v.id}
                    className="flex items-center justify-between rounded-md bg-[#16163A] px-3 py-2"
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-[#A78BFA]">
                        {v.gene_symbol ?? v.gene ?? "—"}
                      </span>
                      <span className="font-mono text-[#B4BAC8]">
                        {formatVariantAlteration(v)}
                      </span>
                      <span className="text-[var(--text-muted)]">{v.variant_type ?? "SNV"}</span>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F59E0B]/10 border border-[#F59E0B]/20 px-2 py-0.5 text-[10px] font-medium text-[#F59E0B]">
                      {sigBadge?.label ?? "VUS"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
