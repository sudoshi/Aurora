/**
 * PatientGenomicsTab — Unified patient genomics summary & variant browser.
 *
 * Composes 4 sections:
 * 1. GenomicBriefing — Explicit-request Abby AI narrative summary (guarded)
 * 2. ActionableVariantsPanel — Recorded P/LP and VUS classifications with full counts
 * 3. TreatmentTimeline — Drug exposure timeline with genomic overlaps
 * 4. GenomicVariantTable — Full searchable/filterable paginated variant table
 */
import { useMemo } from "react";
import { Dna, Loader2 } from "lucide-react";
import {
  usePatientVariantSummary,
  useRadiogenomicsPanel,
  useGeneDrugInteractions,
} from "@/features/genomics/hooks/useGenomics";
import { GenomicBriefing } from "@/features/genomics/components/GenomicBriefing";
import { ActionableVariantsPanel } from "@/features/genomics/components/ActionableVariantsPanel";
import { TreatmentTimeline } from "@/features/genomics/components/TreatmentTimeline";
import { GenomicVariantTable } from "@/features/genomics/components/GenomicVariantTable";
import type {
  GenomicBriefingRequest,
  GenomicBriefingVariant,
  GenomicBriefingDrugExposure,
  GenomicBriefingInteraction,
} from "@/features/genomics/types";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import {
  getVariantIdentifierForAi,
  getVariantSignificance,
  isPathogenicOrLikelyPathogenic,
  normalizeClinicalSignificance,
} from "@/features/genomics/utils/variantClassification";

interface PatientGenomicsTabProps {
  patientId: number;
}

export default function PatientGenomicsTab({ patientId }: PatientGenomicsTabProps) {
  const {
    data: summary,
    isLoading: loadingSummary,
    isError: summaryError,
    isFetching: fetchingSummary,
    refetch: refetchSummary,
  } = usePatientVariantSummary(patientId);
  const {
    data: panel,
    isLoading: loadingPanel,
    isError: panelError,
    isFetching: fetchingPanel,
    refetch: refetchPanel,
  } = useRadiogenomicsPanel(patientId);
  const {
    data: interactions,
    isLoading: loadingInteractions,
    isError: interactionsError,
    isFetching: fetchingInteractions,
    refetch: refetchInteractions,
  } = useGeneDrugInteractions();

  const allInteractions = useMemo(() => interactions ?? [], [interactions]);
  const correlations = useMemo(() => panel?.correlations ?? [], [panel?.correlations]);
  const drugExposures = useMemo(() => panel?.drug_exposures ?? [], [panel?.drug_exposures]);
  const pathogenicVariants = useMemo(
    () =>
      (summary?.pathogenic ?? []).filter((v) =>
        isPathogenicOrLikelyPathogenic(getVariantSignificance(v)),
      ),
    [summary?.pathogenic],
  );

  // Assemble briefing request payload from server-backed summary
  const briefingData = useMemo<GenomicBriefingRequest>(() => {
    const briefingVariants: GenomicBriefingVariant[] = pathogenicVariants.map((v) => {
      const gene = v.gene_symbol ?? v.gene ?? "Unknown";
      const matchedDrugs = allInteractions
        .filter((i) => i.gene.toUpperCase() === gene.toUpperCase())
        .map((i) => `${i.drug} (${i.evidence_level})`);
      const normalizedClassification =
        normalizeClinicalSignificance(getVariantSignificance(v)) ?? "pathogenic";

      return {
        gene,
        variant: getVariantIdentifierForAi(v),
        classification: normalizedClassification,
        evidence_level:
          allInteractions.find(
            (i) => i.gene.toUpperCase() === gene.toUpperCase(),
          )?.evidence_level ?? null,
        therapies: matchedDrugs,
      };
    });

    const briefingDrugExposures: GenomicBriefingDrugExposure[] = drugExposures.map((d) => ({
      drug_name: d.drug_name,
      start_date: d.start_date,
      end_date: d.end_date,
    }));

    const briefingInteractions: GenomicBriefingInteraction[] = correlations
      .filter((c) => c.patient_exposed)
      .map((c) => ({
        gene: c.gene_symbol,
        drug: c.drug_name,
        relationship: c.relationship,
        evidence_level: c.evidence_level,
        mechanism: c.mechanism,
      }));

    return {
      patient_id: patientId,
      variants: briefingVariants,
      drug_exposures: briefingDrugExposures,
      interactions: briefingInteractions,
      total_variant_count: summary?.total_variant_count ?? 0,
    };
  }, [
    pathogenicVariants,
    allInteractions,
    drugExposures,
    correlations,
    patientId,
    summary?.total_variant_count,
  ]);

  const syntheticBeta = isSyntheticBeta();
  const briefingDisabledReason = syntheticBeta
    ? "AI genomic briefing is disabled in the synthetic preview environment."
    : summary?.pathogenic_truncated
      ? `Briefing is disabled while the pathogenic / likely pathogenic list is truncated (${pathogenicVariants.length} of ${summary.pathogenic_count} loaded). Review all variants in the table below.`
      : panelError || interactionsError
        ? "Briefing is disabled because supporting treatment exposure or gene-drug reference queries failed to load. Retry those queries first."
        : null;

  // Loading state
  const isLoading = loadingSummary || loadingPanel || loadingInteractions;
  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--text-muted)]">
        <Loader2 size={24} className="animate-spin text-[#A78BFA]" aria-hidden="true" />
        <span>Loading patient genomic data...</span>
      </div>
    );
  }

  // Error state (avoid misreporting load failure as no genomic data)
  if (summaryError || !summary) {
    return (
      <QueryErrorState
        message="Unable to load genomic variant summary for this patient. Please try again."
        onRetry={() => {
          void refetchSummary();
          if (panelError) void refetchPanel();
          if (interactionsError) void refetchInteractions();
        }}
        isRetrying={fetchingSummary || fetchingPanel || fetchingInteractions}
      />
    );
  }

  // Empty state
  if (summary.total_variant_count === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-[var(--text-muted)]">
        <Dna size={36} className="mb-3 opacity-40" aria-hidden="true" />
        <p className="text-sm font-medium text-[#7A8298]">No genomic data available</p>
        <p className="text-xs mt-1">Upload variant files to see genomic data for this patient</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {(panelError || interactionsError) && (
        <QueryErrorState
          compact
          message="Some reference gene-drug or treatment exposure data could not be loaded. Variant records remain visible below."
          onRetry={() => {
            if (panelError) void refetchPanel();
            if (interactionsError) void refetchInteractions();
          }}
          isRetrying={fetchingPanel || fetchingInteractions}
        />
      )}

      {/* Section 1: Explicit-request Abby Genomic Briefing */}
      <GenomicBriefing
        briefingData={briefingData}
        disabledReason={briefingDisabledReason}
      />

      {/* Section 2: Recorded P/LP and VUS Classifications */}
      <ActionableVariantsPanel
        summary={summary}
        interactions={allInteractions}
        correlations={correlations}
        drugExposures={drugExposures}
        patientId={patientId}
        allVariantsHref="#all-variants-table"
      />

      {/* Section 3: Treatment Timeline */}
      <TreatmentTimeline
        drugExposures={drugExposures}
        correlations={correlations}
      />

      {/* Section 4: Full Paginated Variant Table */}
      <div id="all-variants-table">
        <GenomicVariantTable
          patientId={patientId}
          interactions={allInteractions}
        />
      </div>
    </div>
  );
}
