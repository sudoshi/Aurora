import { useState, useMemo } from "react";
import {
  FlaskConical,
  BookOpen,
  Pill,
  Dna,
  TrendingUp,
  Sparkles,
  AlertTriangle,
} from "lucide-react";
// cn imported if needed by sub-components
import { TabBar, TabPanel } from "@/components/ui/Tabs";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { PatientAutocomplete } from "@/components/ui/PatientAutocomplete";
import { usePatientProfile } from "@/features/patient-profile/hooks/useProfiles";
import { COPILOT_PROFILE_SECTIONS } from "@/features/patient-profile/api/profileApi";
import { TrialMatchResults } from "../components/TrialMatchResults";
import { GuidelineConcordance } from "../components/GuidelineConcordance";
import { DrugInteractionPanel } from "../components/DrugInteractionPanel";
import { useVariantInterpretation, usePrognosticScores } from "../hooks/useDecisionSupport";
import type { PatientContext, VariantInterpretation, PrognosticScore } from "../types/decision-support";

// ---------------------------------------------------------------------------
// Tabs config
// ---------------------------------------------------------------------------

const COPILOT_TABS = [
  { id: "trials", label: "Trial Matching", icon: <FlaskConical size={14} /> },
  { id: "guidelines", label: "Guidelines", icon: <BookOpen size={14} /> },
  { id: "drugs", label: "Drug Interactions", icon: <Pill size={14} /> },
  { id: "genomics", label: "Genomics", icon: <Dna size={14} /> },
  { id: "prognosis", label: "Prognosis", icon: <TrendingUp size={14} /> },
];

// ---------------------------------------------------------------------------
// Genomics sub-component
// ---------------------------------------------------------------------------

function GenomicsPanel({ patientId: _patientId }: { patientId: number | null }) {
  const [gene, setGene] = useState("");
  const [variant, setVariant] = useState("");
  const [cancerType, setCancerType] = useState("");
  const mutation = useVariantInterpretation();

  const handleInterpret = () => {
    if (!gene.trim() || !variant.trim()) return;
    mutation.mutate({
      gene: gene.trim(),
      variant: variant.trim(),
      cancerType: cancerType.trim() || undefined,
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
            Gene
          </label>
          <input
            type="text"
            value={gene}
            onChange={(e) => setGene(e.target.value)}
            placeholder="e.g., BRCA1"
            className="mt-1 w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-base)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[#2DD4BF]/50"
          />
        </div>
        <div>
          <label className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
            Variant
          </label>
          <input
            type="text"
            value={variant}
            onChange={(e) => setVariant(e.target.value)}
            placeholder="e.g., p.R1699W"
            className="mt-1 w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-base)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[#2DD4BF]/50"
          />
        </div>
        <div>
          <label className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
            Cancer Type (optional)
          </label>
          <input
            type="text"
            value={cancerType}
            onChange={(e) => setCancerType(e.target.value)}
            placeholder="e.g., Breast"
            className="mt-1 w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-base)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[#2DD4BF]/50"
          />
        </div>
      </div>
      <Button
        variant="primary"
        size="sm"
        onClick={handleInterpret}
        disabled={!gene.trim() || !variant.trim() || mutation.isPending}
      >
        <Dna size={12} className="mr-1.5" />
        {mutation.isPending ? "Interpreting..." : "Interpret Variant"}
      </Button>

      {mutation.isError && (
        <div className="rounded-lg border border-[#F0607A]/20 bg-[#F0607A]/5 p-4 text-center">
          <p className="text-sm text-[#F0607A]">Failed to interpret variant</p>
        </div>
      )}

      {mutation.data?.ai_status === "degraded" && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-3 text-xs text-[var(--warning-light)]"
        >
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Variant Interpretation Degraded</p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              {mutation.data.error || "The language model is unavailable; variant interpretation could not be generated."}
            </p>
          </div>
        </div>
      )}

      {mutation.data?.interpretation && (
        <div className="space-y-2">
          <VariantResult data={mutation.data.interpretation} />
          {mutation.data.disclaimer && (
            <p className="text-xs text-[var(--text-muted)]">{mutation.data.disclaimer}</p>
          )}
        </div>
      )}

      {!mutation.data && !mutation.isPending && !mutation.isError && (
        <EmptyState
          icon={<Dna size={32} className="text-[var(--text-ghost)]" />}
          title="Genomic Variant Interpretation"
          message="Enter a gene and variant above to get AI-powered interpretation including clinical significance and targeted therapies."
        />
      )}
    </div>
  );
}

function VariantResult({ data }: { data: VariantInterpretation }) {
  return (
    <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-raised)] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          {data.gene} {data.variant}
        </p>
        <Badge variant={data.actionable ? "success" : "inactive"} className="text-[10px]">
          {data.actionable ? "Actionable" : "Not Actionable"}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
            Classification
          </p>
          <p className="text-xs text-[var(--text-secondary)]">{data.classification}</p>
        </div>
        <div>
          <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
            Clinical Significance
          </p>
          <p className="text-xs text-[var(--text-secondary)]">{data.clinical_significance}</p>
        </div>
      </div>

      {data.targeted_therapies.length > 0 && (
        <div>
          <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider mb-1">
            Targeted Therapies
          </p>
          <div className="flex flex-wrap gap-1">
            {data.targeted_therapies.map((t) => (
              <Badge key={t} variant="primary" className="text-[10px]">{t}</Badge>
            ))}
          </div>
        </div>
      )}

      {data.clinical_trials.length > 0 && (
        <div>
          <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider mb-1">
            Related Clinical Trials
          </p>
          <div className="flex flex-wrap gap-1">
            {data.clinical_trials.map((t) => (
              <Badge key={t} variant="accent" className="text-[10px]">{t}</Badge>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Prognosis sub-component
// ---------------------------------------------------------------------------

const RISK_STYLES: Record<string, { color: string; bg: string }> = {
  low_risk:     { color: "#2DD4BF", bg: "#2DD4BF15" },
  intermediate: { color: "#F59E0B", bg: "#F59E0B15" },
  high_risk:    { color: "#F0607A", bg: "#F0607A15" },
};

function PrognosisPanel({ patientContext }: { patientContext: PatientContext | null }) {
  const mutation = usePrognosticScores();
  const data = mutation.data;
  const degraded = data?.ai_status === "degraded";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-xs text-[var(--text-muted)]">
          Compute rule-based and advisory prognostic scores for the loaded patient profile.
        </p>
        <Button
          variant="primary"
          size="sm"
          onClick={() => patientContext && mutation.mutate(patientContext)}
          disabled={!patientContext || mutation.isPending}
        >
          <TrendingUp size={12} className="mr-1.5" />
          {mutation.isPending ? "Computing..." : "Compute Prognostic Scores"}
        </Button>
      </div>

      {mutation.isPending && (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-raised)] p-4 space-y-2">
              <Skeleton variant="text" width="50%" />
              <Skeleton variant="text" width="30%" height="24px" />
              <Skeleton variant="text" width="80%" />
            </div>
          ))}
        </div>
      )}

      {mutation.isError && (
        <div role="alert" className="rounded-lg border border-[var(--critical-border)] bg-[var(--critical-bg)] p-4 text-center">
          <p className="text-sm text-[var(--critical-light)]">Failed to compute prognostic scores</p>
        </div>
      )}

      {data && degraded && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-3 text-xs text-[var(--warning-light)]"
        >
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Prognostic Scoring Degraded</p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              {data.error || "The language model is unavailable; advisory risk stratification could not be completed."}
            </p>
          </div>
        </div>
      )}

      {data && data.scores.length > 0 && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {data.scores.map((score) => (
              <PrognosticCard key={score.score_name} score={score} />
            ))}
          </div>
          {data.disclaimer && (
            <p className="text-xs text-[var(--text-muted)]">{data.disclaimer}</p>
          )}
        </div>
      )}

      {data && !degraded && data.scores.length === 0 && (
        <EmptyState
          icon={<TrendingUp size={32} className="text-[var(--text-ghost)]" />}
          title="No Prognostic Scores"
          message="No prognostic scores could be computed for this patient."
        />
      )}

      {!data && !mutation.isPending && !mutation.isError && (
        <EmptyState
          icon={<TrendingUp size={32} className="text-[var(--text-ghost)]" />}
          title="Prognostic Risk Scores"
          message="Click 'Compute Prognostic Scores' above to run scoring for this patient."
        />
      )}
    </div>
  );
}

function PrognosticCard({ score }: { score: PrognosticScore }) {
  const style = RISK_STYLES[score.category] ?? RISK_STYLES.intermediate;
  const categoryLabel = score.category.replace("_", " ");

  return (
    <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-raised)] p-4 space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wider">
          {score.score_name}
        </p>
        <span
          className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase"
          style={{ color: style.color, backgroundColor: style.bg }}
        >
          {categoryLabel}
        </span>
      </div>
      <p
        className="text-2xl font-bold font-['IBM_Plex_Mono',monospace]"
        style={{ color: style.color }}
      >
        {score.value}
      </p>
      <p className="text-xs text-[var(--text-secondary)]">{score.interpretation}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// CopilotPage
// ---------------------------------------------------------------------------

export default function CopilotPage() {
  const [activeTab, setActiveTab] = useState("trials");
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null);

  const { data: profile, isError: profileError } = usePatientProfile(
    selectedPatientId,
    COPILOT_PROFILE_SECTIONS,
  );

  // Derive patient context from profile
  const patientContext: PatientContext | null = useMemo(() => {
    if (!selectedPatientId || !profile) return null;
    return {
      patient_id: selectedPatientId,
      conditions: (profile.conditions ?? []).map((c) => c.concept_name).filter(Boolean),
      medications: (profile.medications ?? []).map((m) => m.concept_name).filter(Boolean),
      sex: profile.patient.sex ?? undefined,
    };
  }, [selectedPatientId, profile]);

  const currentMedications = useMemo(() => {
    if (!profile) return [];
    return [...new Set((profile.medications ?? []).map((m) => m.concept_name).filter(Boolean))];
  }, [profile]);

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Sparkles size={20} className="text-[#2DD4BF]" />
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            Abby Copilot
          </h1>
        </div>
        <p className="text-sm text-[var(--text-muted)]">
          AI-powered clinical decision support
        </p>
      </div>

      {/* Advisory RUO Notice */}
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-2.5 text-xs text-[var(--warning-light)]"
      >
        <AlertTriangle size={15} className="mt-0.5 shrink-0" />
        <span>
          Advisory AI decision support (Research Use Only). Verify all trial matches, guideline suggestions, drug interactions, and prognostic scores against primary clinical sources.
        </span>
      </div>

      {/* Patient selector */}
      <div className="flex items-center gap-3 flex-wrap">
        <PatientAutocomplete
          id="copilot-patient-search"
          placeholder="Search patient by name, MRN, or ID..."
          submitLabel="Load Patient"
          onSelect={(patientId) => setSelectedPatientId(patientId)}
        />

        {selectedPatientId && profile && (
          <div className="flex items-center gap-2">
            <Badge variant="primary" className="text-xs">
              Patient #{selectedPatientId}
            </Badge>
            <span className="text-xs text-[var(--text-secondary)]">
              {profile.patient.first_name} {profile.patient.last_name}
            </span>
          </div>
        )}
      </div>

      {selectedPatientId && profileError && (
        <div
          role="alert"
          className="rounded-lg border border-[var(--critical-border)] bg-[var(--critical-bg)] px-4 py-3 text-sm text-[var(--critical-light)]"
        >
          Could not load Patient #{selectedPatientId}. Verify the patient ID or search by name/MRN above.
        </div>
      )}

      {/* No patient selected */}
      {!selectedPatientId && (
        <EmptyState
          icon={<Sparkles size={40} className="text-[var(--text-ghost)]" />}
          title="Select a Patient"
          message="Search for a patient by name, MRN, or patient ID above to access clinical decision support tools."
        />
      )}

      {/* Tabs + content */}
      {selectedPatientId && !profileError && (
        <>
          <TabBar
            tabs={COPILOT_TABS}
            activeTab={activeTab}
            onTabChange={setActiveTab}
          />

          <TabPanel id="trials" active={activeTab === "trials"}>
            <TrialMatchResults patientContext={patientContext} />
          </TabPanel>

          <TabPanel id="guidelines" active={activeTab === "guidelines"}>
            <GuidelineConcordance patientContext={patientContext} />
          </TabPanel>

          <TabPanel id="drugs" active={activeTab === "drugs"}>
            <DrugInteractionPanel currentMedications={currentMedications} />
          </TabPanel>

          <TabPanel id="genomics" active={activeTab === "genomics"}>
            <GenomicsPanel patientId={selectedPatientId} />
          </TabPanel>

          <TabPanel id="prognosis" active={activeTab === "prognosis"}>
            <PrognosisPanel patientContext={patientContext} />
          </TabPanel>
        </>
      )}
    </div>
  );
}
