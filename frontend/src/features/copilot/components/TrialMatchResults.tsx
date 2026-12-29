import { useState } from "react";
import { FlaskConical, ChevronDown, AlertTriangle, CheckCircle2, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { useTrialMatch } from "../hooks/useDecisionSupport";
import type { PatientContext, TrialSuggestion } from "../types/decision-support";

const CONFIDENCE_STYLES: Record<string, { color: string; bg: string; border: string }> = {
  high:   { color: "#2DD4BF", bg: "#2DD4BF15", border: "#2DD4BF30" },
  medium: { color: "#F59E0B", bg: "#F59E0B15", border: "#F59E0B30" },
  low:    { color: "#F0607A", bg: "#F0607A15", border: "#F0607A30" },
};

function TrialCard({ trial }: { trial: TrialSuggestion }) {
  const [expanded, setExpanded] = useState(false);
  const style = CONFIDENCE_STYLES[trial.confidence] ?? CONFIDENCE_STYLES.low;

  return (
    <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-raised)]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full text-left p-4 flex items-start justify-between gap-3 hover:bg-[var(--surface-overlay)] transition-colors"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {trial.trial_type}
          </p>
          <p className="text-xs text-[var(--text-muted)] line-clamp-2">
            {trial.rationale}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className="text-xs font-semibold px-2 py-0.5 rounded-full uppercase"
            style={{ color: style.color, backgroundColor: style.bg, border: `1px solid ${style.border}` }}
          >
            {trial.confidence}
          </span>
          <ChevronDown
            size={14}
            className={cn(
              "text-[var(--text-ghost)] transition-transform",
              expanded && "rotate-180",
            )}
          />
        </div>
      </button>

      {expanded && (
        <div className="border-t border-[var(--border-default)] px-4 py-3 space-y-3">
          {trial.key_criteria_met.length > 0 && (
            <div>
              <p className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wider mb-1.5 flex items-center gap-1">
                <CheckCircle2 size={12} className="text-[#2DD4BF]" />
                Criteria Met
              </p>
              <div className="flex flex-wrap gap-1">
                {trial.key_criteria_met.map((c) => (
                  <Badge key={c} variant="success">
                    {c}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {trial.potential_exclusions.length > 0 && (
            <div>
              <p className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wider mb-1.5 flex items-center gap-1">
                <AlertTriangle size={12} className="text-[#F59E0B]" />
                Potential Exclusions
              </p>
              <div className="flex flex-wrap gap-1">
                {trial.potential_exclusions.map((e) => (
                  <Badge key={e} variant="warning">
                    {e}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface TrialMatchResultsProps {
  patientContext: PatientContext | null;
}

export function TrialMatchResults({ patientContext }: TrialMatchResultsProps) {
  const [conditionFocus, setConditionFocus] = useState("");
  const mutation = useTrialMatch();

  const handleRun = () => {
    if (!patientContext) return;
    mutation.mutate({
      patientContext,
      conditionFocus: conditionFocus.trim() || undefined,
    });
  };

  const data = mutation.data;
  const degraded = data?.ai_status === "degraded";
  const suggestions = data?.suggestions ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex-1 min-w-[220px] max-w-md">
          <label
            htmlFor="copilot-trial-focus"
            className="block text-xs font-medium text-[var(--text-muted)] uppercase tracking-wider mb-1"
          >
            Condition Focus (optional)
          </label>
          <input
            id="copilot-trial-focus"
            type="text"
            value={conditionFocus}
            onChange={(e) => setConditionFocus(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleRun()}
            placeholder="e.g., Stage III NSCLC, EGFR mutation"
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-overlay)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[var(--primary)]"
          />
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={handleRun}
          disabled={!patientContext || mutation.isPending}
        >
          <Search size={12} className="mr-1.5" />
          {mutation.isPending ? "Matching..." : "Match Clinical Trials"}
        </Button>
      </div>

      {mutation.isPending && (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-raised)] p-4 space-y-2">
              <Skeleton variant="text" width="60%" />
              <Skeleton variant="text" width="90%" />
              <Skeleton variant="text" width="40%" height="20px" />
            </div>
          ))}
        </div>
      )}

      {mutation.isError && (
        <div role="alert" className="rounded-lg border border-[var(--critical-border)] bg-[var(--critical-bg)] p-4 text-center">
          <p className="text-sm text-[var(--critical-light)]">Failed to load trial matches</p>
          <p className="text-xs text-[var(--text-secondary)] mt-1">Please try again later.</p>
        </div>
      )}

      {data && degraded && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-3 text-xs text-[var(--warning-light)]"
        >
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">AI Trial Matching Degraded</p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              {data.error || "The language model is currently unavailable. No model-derived trial matches were produced."}
            </p>
          </div>
        </div>
      )}

      {data && !degraded && suggestions.length === 0 && (
        <EmptyState
          icon={<FlaskConical size={32} className="text-[var(--text-ghost)]" />}
          title="No trial matches found"
          message="No clinical trials matched this patient's profile. Try adjusting the condition focus."
        />
      )}

      {suggestions.length > 0 && (
        <div className="space-y-3">
          {suggestions.map((trial, i) => (
            <TrialCard key={`${trial.trial_type}-${i}`} trial={trial} />
          ))}
          {data?.disclaimer && (
            <p className="text-xs text-[var(--text-muted)]">{data.disclaimer}</p>
          )}
        </div>
      )}

      {!data && !mutation.isPending && !mutation.isError && (
        <EmptyState
          icon={<FlaskConical size={32} className="text-[var(--text-ghost)]" />}
          title="Clinical Trial Matching"
          message="Click 'Match Clinical Trials' to evaluate candidate trial criteria for this patient."
        />
      )}
    </div>
  );
}
