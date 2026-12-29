import { useEffect, useState } from "react";
import { Loader2, Sparkles, CheckCircle, ExternalLink, AlertCircle, Clock } from "lucide-react";
import { useDraftDecision, useRecordDecision } from "../hooks/useDecisionDraft";
import type { DecisionDraft, RecordDecisionPayload } from "../types/decisionDraft";
import { isSyntheticBeta } from "@/lib/syntheticBeta";

const DECISION_TYPES: { value: string; label: string }[] = [
  { value: "treatment_recommendation", label: "Treatment Recommendation" },
  { value: "diagnostic_workup", label: "Diagnostic Workup" },
  { value: "referral", label: "Referral" },
  { value: "monitoring_plan", label: "Monitoring Plan" },
  { value: "palliative", label: "Palliative" },
  { value: "other", label: "Other" },
];

function extractRecordError(error: unknown): { message: string; expired: boolean } {
  const maybe = error as {
    response?: { status?: number; data?: { message?: string } };
    message?: string;
  };
  const status = maybe.response?.status;
  const serverMessage = maybe.response?.data?.message;
  const isExpired =
    status === 410 ||
    (typeof serverMessage === "string" && /expir/i.test(serverMessage));

  if (isExpired) {
    return {
      message:
        serverMessage ??
        "This AI draft has expired. Please re-draft before recording.",
      expired: true,
    };
  }
  return {
    message: serverMessage ?? "Failed to record decision. Please try again.",
    expired: false,
  };
}

function isTimestampExpired(iso?: string): boolean {
  if (!iso) return false;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return false;
  return Date.now() >= parsed;
}

interface Props {
  caseId: number;
}

export function AbbyDecisionDraft({ caseId }: Props) {
  const syntheticBeta = isSyntheticBeta();
  const draftMutation = useDraftDecision(caseId);
  const recordMutation = useRecordDecision(caseId);

  const [draft, setDraft] = useState<DecisionDraft | null>(null);
  const [decisionType, setDecisionType] = useState("");
  const [recommendation, setRecommendation] = useState("");
  const [rationale, setRationale] = useState("");
  const [reviewerConfidenceInput, setReviewerConfidenceInput] = useState("");
  const [reviewerConfidenceError, setReviewerConfidenceError] = useState<string | null>(null);
  const [acceptedSourceIndices, setAcceptedSourceIndices] = useState<number[]>([]);
  const [evidenceReviewed, setEvidenceReviewed] = useState(false);
  const [isExpired, setIsExpired] = useState(false);
  const [recorded, setRecorded] = useState(false);

  // Track client-side draft expiry without polling the server
  useEffect(() => {
    if (!draft?.expires_at) {
      setIsExpired(false);
      return;
    }

    const checkExpiry = () => setIsExpired(isTimestampExpired(draft.expires_at));
    checkExpiry();
    const timer = window.setInterval(checkExpiry, 15_000);
    return () => window.clearInterval(timer);
  }, [draft?.expires_at]);

  const handleDraft = () => {
    if (syntheticBeta) return;
    setEvidenceReviewed(false);
    setReviewerConfidenceInput("");
    setReviewerConfidenceError(null);
    setIsExpired(false);
    recordMutation.reset();

    draftMutation.mutate(undefined, {
      onSuccess: (result) => {
        setDraft(result);
        setDecisionType(result.decision_type);
        setRecommendation(result.recommendation);
        setRationale(result.rationale);
        setAcceptedSourceIndices(result.sources.map((_, idx) => idx));
        setIsExpired(isTimestampExpired(result.expires_at));
      },
    });
  };

  const toggleSourceIndex = (idx: number) => {
    setAcceptedSourceIndices((prev) =>
      prev.includes(idx)
        ? prev.filter((i) => i !== idx)
        : [...prev, idx].sort((a, b) => a - b),
    );
  };

  const handleRecord = () => {
    if (!draft) return;
    if (isTimestampExpired(draft.expires_at)) {
      setIsExpired(true);
      return;
    }

    let normalizedReviewerConfidence: number | null = null;
    const trimmedConfidence = reviewerConfidenceInput.trim();
    if (trimmedConfidence !== "") {
      const parsed = Number(trimmedConfidence);
      if (Number.isNaN(parsed) || parsed < 0 || parsed > 100) {
        setReviewerConfidenceError("Reviewer confidence must be between 0 and 100%.");
        return;
      }
      normalizedReviewerConfidence = Math.round(parsed * 100) / 10000;
    }
    setReviewerConfidenceError(null);

    const sortedAccepted = [...acceptedSourceIndices].sort((a, b) => a - b);
    const acceptedSources = sortedAccepted
      .map((i) => draft.sources[i])
      .filter((s): s is DecisionDraft["sources"][number] => Boolean(s));

    const payload: RecordDecisionPayload = {
      decision_type: decisionType,
      recommendation,
      rationale,
      ai_generated: true,
      ai_model: draft.model,
      ai_confidence: draft.confidence,
      ai_sources: acceptedSources,
      ...(draft.draft_id
        ? {
            draft_id: draft.draft_id,
            ai_review: {
              evidence_reviewed: true,
              accepted_source_indices: sortedAccepted,
              reviewer_confidence: normalizedReviewerConfidence,
            },
          }
        : {}),
    };

    recordMutation.mutate(payload, {
      onSuccess: () => setRecorded(true),
      onError: (err) => {
        if (extractRecordError(err).expired) {
          setIsExpired(true);
        }
      },
    });
  };

  if (recorded) {
    return (
      <div
        role="status"
        className="rounded-lg border border-[var(--surface-elevated)] bg-[var(--surface-raised)] p-4"
      >
        <div className="flex items-center gap-2">
          <CheckCircle size={16} className="text-[var(--teal)]" aria-hidden="true" />
          <span className="text-sm font-medium text-[var(--text-primary)]">
            Decision recorded successfully.
          </span>
        </div>
      </div>
    );
  }

  const recordErr = recordMutation.isError
    ? extractRecordError(recordMutation.error)
    : null;

  return (
    <div className="rounded-lg border border-[var(--surface-elevated)] bg-[var(--surface-raised)] p-4 space-y-4">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles size={14} className="text-[var(--accent)]" aria-hidden="true" />
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Draft with Abby
          </span>
        </div>
        {!draft && (
          <button
            type="button"
            onClick={handleDraft}
            disabled={syntheticBeta || draftMutation.isPending}
            title={
              syntheticBeta
                ? "AI decision drafting is disabled in the isolated synthetic beta"
                : undefined
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--surface-elevated)] bg-[var(--surface-raised)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--teal)] hover:text-[var(--teal)] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {draftMutation.isPending ? (
              <>
                <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                Drafting…
              </>
            ) : (
              <>
                <Sparkles size={12} aria-hidden="true" />
                Draft with Abby
              </>
            )}
          </button>
        )}
      </div>

      {syntheticBeta && !draft && (
        <div
          role="note"
          className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
        >
          AI decision drafting is disabled in this synthetic beta because no external decision-generation LLM provider is connected. Use <strong>Propose Decision</strong> below to record manual decisions and review history.
        </div>
      )}

      {/* Draft generation error state */}
      {draftMutation.isError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-[#F0607A]/20 bg-[#F0607A]/5 p-2"
        >
          <AlertCircle size={12} className="text-[#F0607A]" aria-hidden="true" />
          <span className="text-xs text-[#F0607A]">
            Failed to generate draft. Please try again.
          </span>
        </div>
      )}

      {/* Draft form */}
      {draft && (
        <div className="space-y-4">
          {/* Disclaimer */}
          <div
            role="note"
            className="flex items-start gap-2 rounded-md border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2"
          >
            <AlertCircle size={14} className="mt-0.5 shrink-0 text-[var(--warning-light)]" aria-hidden="true" />
            <p className="text-xs text-[var(--warning-light)]">
              AI-drafted advisory — review before recording. Non-device decision support (Research Use Only).
            </p>
          </div>

          {/* Expiry banner / status */}
          {draft.expires_at && (
            isExpired ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 rounded-md border border-[var(--critical-border)] bg-[var(--critical-bg)] px-3 py-2 text-xs text-[var(--critical-light)]"
              >
                <span className="flex items-center gap-1.5">
                  <Clock size={13} aria-hidden="true" className="shrink-0" />
                  This draft has expired. Re-draft to generate a fresh advisory before recording.
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <Clock size={12} aria-hidden="true" />
                <span>
                  Draft expires at{" "}
                  {new Date(draft.expires_at).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            )
          )}

          {/* AI Confidence vs Reviewer Confidence */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            {(() => {
              const pct = Math.round(draft.confidence * 100);
              const tierColor =
                draft.confidence >= 0.8
                  ? "var(--ai-high)"
                  : draft.confidence >= 0.5
                    ? "var(--ai-medium)"
                    : "var(--ai-low)";
              const tierLabel =
                draft.confidence >= 0.8
                  ? "High"
                  : draft.confidence >= 0.5
                    ? "Moderate"
                    : "Low";
              return (
                <div className="flex items-center gap-2 py-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    AI Confidence
                  </span>
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${tierColor} 15%, transparent)`,
                      color: tierColor,
                    }}
                  >
                    <span>{pct}%</span>
                    <span>({tierLabel})</span>
                  </span>
                </div>
              );
            })()}

            <div className="form-group !mb-0">
              <label htmlFor="abby-reviewer-confidence" className="form-label">
                Reviewer Confidence (0–100%, optional)
              </label>
              <input
                id="abby-reviewer-confidence"
                type="number"
                min={0}
                max={100}
                step={1}
                value={reviewerConfidenceInput}
                onChange={(e) => {
                  setReviewerConfidenceError(null);
                  setReviewerConfidenceInput(e.target.value);
                }}
                placeholder="Optional (0–100)"
                className="form-input"
              />
            </div>
          </div>

          {reviewerConfidenceError && (
            <p role="alert" className="text-xs text-[#F0607A]">
              {reviewerConfidenceError}
            </p>
          )}

          {/* Decision type */}
          <div className="form-group">
            <label htmlFor="abby-decision-type" className="form-label">
              Decision Type
            </label>
            <select
              id="abby-decision-type"
              value={decisionType}
              onChange={(e) => setDecisionType(e.target.value)}
              className="form-input"
            >
              {DECISION_TYPES.map((dt) => (
                <option key={dt.value} value={dt.value}>
                  {dt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Recommendation */}
          <div className="form-group">
            <label htmlFor="abby-recommendation" className="form-label">
              Recommendation
            </label>
            <textarea
              id="abby-recommendation"
              rows={3}
              value={recommendation}
              onChange={(e) => setRecommendation(e.target.value)}
              className="form-input resize-y"
            />
          </div>

          {/* Rationale */}
          <div className="form-group">
            <label htmlFor="abby-rationale" className="form-label">
              Rationale
            </label>
            <textarea
              id="abby-rationale"
              rows={4}
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              className="form-input resize-y"
            />
          </div>

          {/* Guideline references */}
          {draft.guideline_references.length > 0 && (
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Guideline References
              </span>
              <ul className="mt-1 space-y-0.5">
                {draft.guideline_references.map((ref) => (
                  <li key={ref} className="text-xs text-[var(--text-secondary)]">
                    {ref}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Evidence sources with explicit per-source include/exclude review */}
          {draft.sources.length > 0 && (
            <fieldset className="space-y-1.5">
              <legend className="mb-1 flex items-center gap-3 w-full">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Evidence Sources
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">
                  {acceptedSourceIndices.length} of {draft.sources.length} included
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">
                  {draft.evidence_counts.articles > 0 &&
                    `${draft.evidence_counts.articles} article${draft.evidence_counts.articles !== 1 ? "s" : ""}`}
                  {draft.evidence_counts.trials > 0 &&
                    ` · ${draft.evidence_counts.trials} trial${draft.evidence_counts.trials !== 1 ? "s" : ""}`}
                  {draft.evidence_counts.variants > 0 &&
                    ` · ${draft.evidence_counts.variants} variant${draft.evidence_counts.variants !== 1 ? "s" : ""}`}
                </span>
              </legend>
              <ul className="space-y-1.5">
                {draft.sources.map((src, idx) => {
                  const included = acceptedSourceIndices.includes(idx);
                  return (
                    <li
                      key={`${src.id}-${idx}`}
                      className="flex items-center gap-2 rounded border border-[var(--border-default)] bg-[var(--surface-overlay)] px-2.5 py-1.5"
                    >
                      <input
                        id={`abby-source-${idx}`}
                        type="checkbox"
                        checked={included}
                        onChange={() => toggleSourceIndex(idx)}
                        aria-label={`Include source: ${src.title}`}
                        className="h-3.5 w-3.5 shrink-0 accent-[var(--primary)]"
                      />
                      <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 text-[10px] font-medium uppercase text-[var(--text-muted)]">
                        {src.type}
                      </span>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className={`flex flex-1 min-w-0 items-center gap-1 text-xs hover:underline ${
                          included
                            ? "text-[var(--teal)]"
                            : "text-[var(--text-muted)] line-through"
                        }`}
                      >
                        <span className="truncate">{src.title}</span>
                        <ExternalLink size={10} className="shrink-0" aria-hidden="true" />
                      </a>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          included
                            ? "bg-[#2DD4BF]/15 text-[#2DD4BF]"
                            : "bg-[#F0607A]/15 text-[#F0607A]"
                        }`}
                      >
                        {included ? "Included" : "Excluded"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          )}

          {/* Record error */}
          {recordErr && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-md border border-[#F0607A]/20 bg-[#F0607A]/5 p-2"
            >
              <AlertCircle size={12} className="text-[#F0607A] shrink-0" aria-hidden="true" />
              <span className="text-xs text-[#F0607A]">{recordErr.message}</span>
            </div>
          )}

          {/* Evidence review attestation gate */}
          <label className="flex items-start gap-2.5 rounded-md border border-[var(--border-default)] bg-[var(--surface-overlay)] px-3 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={evidenceReviewed}
              onChange={(e) => setEvidenceReviewed(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
            />
            <span className="text-xs text-[var(--text-secondary)]">
              I have reviewed the AI-drafted recommendation, rationale, and supporting evidence before recording.
            </span>
          </label>

          {/* Actions */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={handleDraft}
              disabled={draftMutation.isPending || recordMutation.isPending}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] disabled:opacity-50"
            >
              Re-draft
            </button>
            <button
              type="button"
              onClick={handleRecord}
              disabled={
                recordMutation.isPending ||
                !recommendation.trim() ||
                !evidenceReviewed ||
                isExpired
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--primary)] px-4 py-1.5 text-xs font-semibold text-[#050510] transition-colors hover:bg-[var(--primary-light)] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {recordMutation.isPending ? (
                <>
                  <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                  Recording…
                </>
              ) : (
                "Confirm & record"
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
