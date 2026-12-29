import { useState } from "react";
import {
  Activity,
  Loader2,
  CheckCircle2,
  XCircle,
  MinusCircle,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Cpu,
} from "lucide-react";
import {
  usePatientResponseAssessments,
  useComputeResponse,
} from "../hooks/useImaging";
import type { ImagingResponseAssessment, TimelineStudy } from "../types";
import { QueryErrorState } from "@/components/ui/QueryErrorState";

// ── Response Category Styling ────────────────────────────────────────────

const RESPONSE_STYLES: Record<
  string,
  { color: string; bg: string; icon: typeof CheckCircle2; label: string }
> = {
  CR: { color: "#2DD4BF", bg: "#2DD4BF", icon: CheckCircle2, label: "Complete Response" },
  PR: { color: "#60A5FA", bg: "#60A5FA", icon: Activity, label: "Partial Response" },
  SD: { color: "#9D75F8", bg: "#9D75F8", icon: MinusCircle, label: "Stable Disease" },
  PD: { color: "#F0607A", bg: "#F0607A", icon: XCircle, label: "Progressive Disease" },
  NE: { color: "#9AA3BA", bg: "#9AA3BA", icon: HelpCircle, label: "Not Evaluable" },
};

const CRITERIA_LABELS: Record<string, string> = {
  recist: "RECIST 1.1",
  ct_severity: "CT Severity",
  deauville: "Deauville/Lugano",
  rano: "RANO",
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function formatAssessmentDate(iso: string | null | undefined): string {
  if (!iso) return "Just computed";
  const dt = new Date(iso);
  return Number.isNaN(dt.getTime()) ? "Date unavailable" : dt.toLocaleDateString();
}

interface ResponseAssessmentPanelProps {
  personId: number;
  studies: TimelineStudy[];
}

export default function ResponseAssessmentPanel({
  personId,
  studies,
}: ResponseAssessmentPanelProps) {
  const {
    data: assessments,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = usePatientResponseAssessments(personId);
  const computeMutation = useComputeResponse();

  const [selectedStudyId, setSelectedStudyId] = useState<number>(0);
  const [selectedCriteria, setSelectedCriteria] = useState("auto");
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const handleCompute = () => {
    if (!selectedStudyId) return;
    computeMutation.mutate({
      personId,
      current_study_id: selectedStudyId,
      criteria_type: selectedCriteria,
    });
  };

  return (
    <div className="space-y-4">
      {/* Compute new assessment */}
      <div className="rounded-lg border border-[#A78BFA]/30 bg-[#A78BFA]/5 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Activity size={14} className="text-[#A78BFA]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[#E8ECF4]">
            Compute Response Assessment
          </h3>
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          Limited research-only baseline target lesion comparison (RECIST 1.1 target sums only; nadir, non-target lesions, and new lesions are not evaluated). <strong className="text-[#E8ECF4]">NE</strong> means Not Evaluable — missing or incomparable measurements never imply zero. Auto-computed results are unconfirmed and require clinician review.
        </p>
        <div className="flex items-end gap-3 flex-wrap">
          <div className="flex-1 min-w-[180px]">
            <label
              htmlFor="response-current-study"
              className="block text-xs text-[var(--text-muted)] mb-1"
            >
              Current Study (timepoint)
            </label>
            <select
              id="response-current-study"
              className="w-full rounded-lg bg-[#0A0A18] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] focus:outline-none focus:border-[#A78BFA] transition-colors"
              value={selectedStudyId}
              onChange={(e) => setSelectedStudyId(parseInt(e.target.value, 10))}
            >
              <option value="0">Select a study...</option>
              {studies
                .filter((s) => s.measurement_count > 0)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.study_date ?? "Unknown"} -- {s.modality ?? "?"} · {s.measurement_count} measurements
                  </option>
                ))}
            </select>
          </div>
          <div className="min-w-[140px]">
            <label
              htmlFor="response-criteria-select"
              className="block text-xs text-[var(--text-muted)] mb-1"
            >
              Criteria
            </label>
            <select
              id="response-criteria-select"
              className="w-full rounded-lg bg-[#0A0A18] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] focus:outline-none focus:border-[#A78BFA] transition-colors"
              value={selectedCriteria}
              onChange={(e) => setSelectedCriteria(e.target.value)}
            >
              <option value="auto">Auto (RECIST 1.1)</option>
              <option value="recist">RECIST 1.1</option>
            </select>
          </div>
          <button
            type="button"
            onClick={handleCompute}
            disabled={!selectedStudyId || computeMutation.isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-[#A78BFA] px-4 py-2 text-sm font-medium text-[#0A0A18] hover:bg-[#9370F5] disabled:opacity-50 transition-colors"
          >
            {computeMutation.isPending ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Activity size={14} aria-hidden="true" />
            )}
            Assess
          </button>
        </div>

        {/* Newly computed result — explicitly unconfirmed */}
        {computeMutation.isSuccess && (
          <ResponseBadge
            assessment={{
              ...(computeMutation.data as ImagingResponseAssessment),
              source_type: "computed",
              is_confirmed: false,
              assessed_by: null,
            }}
            expanded
          />
        )}

        {computeMutation.isError && (
          <div
            role="alert"
            className="rounded-lg border border-[#F0607A]/30 bg-[#F0607A]/10 px-4 py-3 text-sm text-[#F0607A]"
          >
            Unable to compute response assessment for the selected study. Confirm longitudinal measurements are available and try again.
          </div>
        )}
      </div>

      {/* Assessment History */}
      <div className="rounded-lg border border-[#1C1C48] bg-[#10102A]">
        <div className="px-4 py-3 border-b border-[#1C1C48]">
          <h3 className="text-sm font-semibold text-[#E8ECF4] flex items-center gap-2">
            <Activity size={14} className="text-[#2DD4BF]" aria-hidden="true" />
            Assessment History
          </h3>
        </div>

        {isLoading && (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-[var(--text-muted)]">
            <Loader2 size={16} className="animate-spin text-[#2DD4BF]" aria-hidden="true" />
            <span>Loading response assessments...</span>
          </div>
        )}

        {!isLoading && isError && (
          <div className="p-4">
            <QueryErrorState
              compact
              message="Unable to load response assessment history."
              onRetry={() => void refetch()}
              isRetrying={isFetching}
            />
          </div>
        )}

        {!isLoading && !isError && (!assessments || assessments.length === 0) && (
          <div className="p-6 text-center text-sm text-[var(--text-muted)]">
            No response assessments recorded yet. Select a study timepoint above to compute one.
          </div>
        )}

        {!isLoading && !isError && assessments && assessments.length > 0 && (
          <div className="divide-y divide-[#16163A]">
            {assessments.map((a) => (
              <div key={a.id} className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => setExpandedId(expandedId === a.id ? null : a.id)}
                  className="w-full text-left"
                  aria-expanded={expandedId === a.id}
                >
                  <ResponseBadge assessment={a} expanded={expandedId === a.id} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Response Badge ───────────────────────────────────────────────────────

function ResponseBadge({
  assessment,
  expanded,
}: {
  assessment: Partial<ImagingResponseAssessment>;
  expanded?: boolean;
}) {
  const rawCategory =
    typeof assessment.response_category === "string"
      ? assessment.response_category.trim()
      : "";
  const categoryKey = rawCategory.toUpperCase();
  const hasCategory = rawCategory.length > 0;
  const style = hasCategory
    ? RESPONSE_STYLES[categoryKey] ?? {
        color: "#9AA3BA",
        bg: "#9AA3BA",
        icon: HelpCircle,
        label: rawCategory,
      }
    : {
        color: "#9AA3BA",
        bg: "#9AA3BA",
        icon: HelpCircle,
        label: "Category unavailable",
      };
  const Icon = style.icon;
  const criteria = assessment.criteria_type
    ? CRITERIA_LABELS[assessment.criteria_type] ?? assessment.criteria_type
    : "Unspecified criteria";

  const isManual = assessment.source_type === "manual";
  const isClinicianConfirmed =
    assessment.is_confirmed === true &&
    assessment.assessed_by != null &&
    assessment.source_type !== "computed";

  const hasBaseline = isFiniteNumber(assessment.baseline_value);
  const hasNadir = isFiniteNumber(assessment.nadir_value);
  const hasCurrent = isFiniteNumber(assessment.current_value);
  const hasAnyMetric = hasBaseline || hasNadir || hasCurrent;

  const hasPctBaseline = isFiniteNumber(assessment.percent_change_from_baseline);
  const hasPctNadir = isFiniteNumber(assessment.percent_change_from_nadir);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Category badge */}
        <div
          className="flex items-center gap-1.5 rounded-full px-3 py-1"
          style={{ backgroundColor: `${style.bg}18`, color: style.color }}
        >
          <Icon size={14} aria-hidden="true" />
          <span className="text-xs font-semibold">
            {hasCategory ? rawCategory : "Unavailable"}
          </span>
        </div>

        <span className="text-xs text-[var(--text-muted)]">{style.label}</span>
        <span className="text-[10px] text-[var(--text-muted)] bg-[#1C1C48] px-2 py-0.5 rounded">
          {criteria}
        </span>

        {isClinicianConfirmed ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-2 py-0.5 text-[10px] font-medium text-[#2DD4BF]">
            <CheckCircle2 size={10} aria-hidden="true" />
            Clinician confirmed
          </span>
        ) : isManual ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#F59E0B]/40 bg-[#F59E0B]/10 px-2 py-0.5 text-[10px] font-medium text-[#F59E0B]">
            <HelpCircle size={10} aria-hidden="true" />
            Unconfirmed manual
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#A78BFA]/40 bg-[#A78BFA]/10 px-2 py-0.5 text-[10px] font-medium text-[#A78BFA]">
            <Cpu size={10} aria-hidden="true" />
            Computed · Unconfirmed
          </span>
        )}

        <span className="text-xs text-[var(--text-muted)] ml-auto">
          {formatAssessmentDate(assessment.assessment_date)}
        </span>

        {expanded ? (
          <ChevronUp size={14} className="text-[var(--text-muted)]" aria-hidden="true" />
        ) : (
          <ChevronDown size={14} className="text-[var(--text-muted)]" aria-hidden="true" />
        )}
      </div>

      {/* Server rationale (always shown when provided) */}
      {assessment.rationale && (
        <p className="pl-4 text-xs text-[var(--text-muted)] italic">
          {assessment.rationale}
        </p>
      )}

      {expanded && (
        <div className="pl-4 space-y-2">
          {/* Metrics (only render finite numeric values — never coerce missing values to 0) */}
          {hasAnyMetric ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {hasBaseline && (
                <MetricCard label="Baseline" value={assessment.baseline_value!} />
              )}
              {hasNadir && <MetricCard label="Nadir" value={assessment.nadir_value!} />}
              {hasCurrent && (
                <MetricCard label="Current" value={assessment.current_value!} />
              )}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              Quantitative measurement values not available (not evaluable or missing — never zero).
            </p>
          )}

          {/* Percent changes */}
          {(hasPctBaseline || hasPctNadir) && (
            <div className="flex flex-wrap gap-4">
              {hasPctBaseline && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[var(--text-muted)]">vs Baseline:</span>
                  <PercentChip value={assessment.percent_change_from_baseline!} />
                </div>
              )}
              {hasPctNadir && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[var(--text-muted)]">vs Nadir:</span>
                  <PercentChip value={assessment.percent_change_from_nadir!} />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-[#0A0A18] border border-[#1C1C48] px-3 py-2">
      <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">{label}</p>
      <p className="text-sm font-semibold font-mono text-[#E8ECF4]">{value.toFixed(1)}</p>
    </div>
  );
}

function PercentChip({ value }: { value: number }) {
  const color = value > 5 ? "#F0607A" : value < -5 ? "#2DD4BF" : "#9D75F8";
  return (
    <span
      className="font-mono text-[10px] font-medium px-1.5 py-0.5 rounded"
      style={{ backgroundColor: `${color}18`, color }}
    >
      {value > 0 ? "+" : ""}
      {value.toFixed(1)}%
    </span>
  );
}
