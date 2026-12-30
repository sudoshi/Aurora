import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FileText } from "lucide-react";
import {
  usePatientVariantSummary,
  useRadiogenomicsPanel,
  useGeneDrugInteractions,
} from "@/features/genomics/hooks/useGenomics";
import { GenomicBriefing } from "@/features/genomics/components/GenomicBriefing";
import { ActionableVariantsPanel } from "@/features/genomics/components/ActionableVariantsPanel";
import { FhirReportDialog } from "@/features/genomics/components/FhirReportDialog";
import { PrecisionRecommendations } from "@/features/genomics/components/PrecisionRecommendations";
import { TreatmentTimeline } from "@/features/genomics/components/TreatmentTimeline";
import { GenomicVariantTable } from "@/features/genomics/components/GenomicVariantTable";
import type {
  GenomicBriefingRequest,
  GenomicBriefingVariant,
  GenomicBriefingDrugExposure,
  GenomicBriefingInteraction,
} from "@/features/genomics/types";
import { ReanalysisAlertsPanel } from "@/features/reanalysis/components/ReanalysisAlertsPanel";
import { formatDate } from "@/lib/dates";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import {
  getVariantIdentifierForAi,
  getVariantSignificance,
  isPathogenicOrLikelyPathogenic,
  normalizeClinicalSignificance,
} from "@/features/genomics/utils/variantClassification";

const FIRST_STUDIES = 4;

interface PatientGenomicsTabProps {
  patientId: number;
}

/** Variants, their consequences for treatment, and the imaging and drugs recorded beside them. */
export default function PatientGenomicsTab({ patientId }: PatientGenomicsTabProps) {
  const [allStudies, setAllStudies] = useState(false);
  const [showReport, setShowReport] = useState(false);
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
      ? `Briefing is disabled while the pathogenic or oncogenic list is truncated (${pathogenicVariants.length} of ${summary.pathogenic_count} loaded). Review all variants in the table below.`
      : panelError || interactionsError
        ? "Briefing is disabled because supporting treatment exposure or gene-drug reference queries failed to load. Retry those queries first."
        : null;

  if (loadingSummary || loadingPanel || loadingInteractions) {
    return <div className="skeleton skeleton-card" role="status" aria-label="Loading patient genomic data" />;
  }

  // A failed request must not read as "no genomic data".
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

  if (summary.total_variant_count === 0) {
    return (
      <div className="empty-state">
        <p className="empty-title">No genomic data available</p>
        <p className="empty-message">Upload a variant file and match its samples to this patient to see variants here.</p>
        <Link className="btn btn-secondary" to="/genomics?tab=uploads">Go to uploads</Link>
      </div>
    );
  }

  const studies = panel?.imaging.studies ?? [];
  return (
    <div className="stack">
      <div className="toolbar">
        <Link className="btn btn-ghost btn-sm" to={`/genomics/tumor-board?patient=${patientId}`}>Compare with similar patients</Link>
        <button type="button" className="btn btn-secondary btn-sm toolbar-end" onClick={() => setShowReport(true)}><FileText size={15} aria-hidden="true" /> FHIR report</button>
      </div>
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
      <ActionableVariantsPanel summary={summary} interactions={allInteractions} correlations={correlations} patientId={patientId} />
      <PrecisionRecommendations recommendations={panel?.recommendations ?? []} />
      <GenomicBriefing briefingData={briefingData} disabledReason={briefingDisabledReason} />
      <section>
        <div className="section-head"><h3 className="section-title">Reanalysis alerts</h3></div>
        <ReanalysisAlertsPanel patientId={patientId} />
      </section>
      <TreatmentTimeline drugExposures={drugExposures} correlations={correlations} />
      {studies.length > 0 && (
        <section>
          <div className="section-head"><h3 className="section-title">Imaging to read beside the variants</h3></div>
          <ul className="rows">
            {(allStudies ? studies : studies.slice(0, FIRST_STUDIES)).map((s) => (
              <li key={s.id}>
                <Link className="row" to={`/imaging/studies/${s.id}`}>
                  <span className="lane-key lane-imaging" aria-hidden="true" />
                  <span className="row-main">
                    <span className="row-title">{[s.modality, s.description ?? s.body_part].filter(Boolean).join(", ")}</span>
                    <span className="row-meta">{formatDate(s.study_date)}{s.measurement_count > 0 && `, ${s.measurement_count} ${s.measurement_count === 1 ? "measurement" : "measurements"}`}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {studies.length > FIRST_STUDIES && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAllStudies((v) => !v)}>{allStudies ? "Show fewer" : `Show all ${studies.length} studies`}</button>}
        </section>
      )}
      <div id="all-variants-table">
        <GenomicVariantTable patientId={patientId} interactions={allInteractions} />
      </div>
      {showReport && <FhirReportDialog patientId={patientId} onClose={() => setShowReport(false)} />}
    </div>
  );
}
