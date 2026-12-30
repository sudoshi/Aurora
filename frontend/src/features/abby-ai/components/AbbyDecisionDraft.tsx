import { AbbyAvatar } from "@/components/ui/AbbyAvatar";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatDateTime } from "@/lib/dates";
import { useDraftDecision, useRecordDecision } from "../hooks/useDecisionDraft";
import type { DecisionDraft, RecordDecisionPayload } from "../types/decisionDraft";
import { OutsideModelNotice } from "@/components/ui/OutsideModelNotice";
import { isAiConnected } from "@/lib/syntheticBeta";

const DECISION_TYPES: { value: string; label: string }[] = [
  { value: "treatment_recommendation", label: "Treatment recommendation" },
  { value: "diagnostic_workup", label: "Diagnostic workup" },
  { value: "referral", label: "Referral" },
  { value: "monitoring_plan", label: "Monitoring plan" },
  { value: "palliative", label: "Palliative care" },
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

function confidenceLabel(confidence: number): string {
  if (confidence >= 0.8) return "high";
  return confidence >= 0.5 ? "moderate" : "low";
}

/** "2 articles, 1 trial" */
function evidenceSummary({ articles, trials, variants }: DecisionDraft["evidence_counts"]): string {
  const counts: [number, string][] = [[articles, "article"], [trials, "trial"], [variants, "variant"]];
  return counts.filter(([count]) => count > 0).map(([count, noun]) => `${count} ${noun}${count === 1 ? "" : "s"}`).join(", ");
}

interface Props {
  caseId: number;
}

export function AbbyDecisionDraft({ caseId }: Props) {
  const aiOff = !isAiConnected();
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
    if (aiOff) return;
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

  if (recorded) return <p role="status" className="notice">Decision recorded successfully.</p>;

  const recordErr = recordMutation.isError ? extractRecordError(recordMutation.error) : null;

  return (
    <section className="panel" aria-label="Draft with Abby">
      <div className="section-head">
        <h3 className="section-title">Decision draft</h3>
        {!draft && (
          <Button size="sm" onClick={handleDraft} disabled={aiOff || draftMutation.isPending} title={aiOff ? "AI decision drafting is disabled in the synthetic beta" : undefined}>
            <AbbyAvatar size={18} />{draftMutation.isPending ? "Drafting" : "Draft with Abby"}
          </Button>
        )}
      </div>
      {!draft && !aiOff && <p className="section-note">Abby reads the case and proposes a recommendation with its sources. Nothing is recorded until you review and confirm it.</p>}
      {!draft && <OutsideModelNotice />}
      {aiOff && !draft && (
        <p role="note" className="section-note">AI decision drafting is off in this synthetic beta because no language model is connected. You can still record a decision yourself.</p>
      )}
      {draftMutation.isError && <p role="alert" className="form-error">Failed to generate draft. Please try again.</p>}

      {draft && (
        <>
          <p role="note" className="notice notice-warning">Drafted by AI. Review before recording. Research use only, not a medical device.</p>
          {draft.expires_at && (isExpired
            ? <p role="alert" className="form-error">This draft has expired. Re-draft before recording.</p>
            : <p className="section-note">You can record this draft until {formatDateTime(draft.expires_at)}.</p>)}

          <div className="form-grid" style={{ marginTop: 14 }}>
            <div className="form-group">
              <label htmlFor="abby-decision-type" className="form-label">Decision type</label>
              <select id="abby-decision-type" value={decisionType} onChange={(e) => setDecisionType(e.target.value)} className="form-input form-select">
                {DECISION_TYPES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
              <p className="form-helper">Model confidence: <strong className="num">{Math.round(draft.confidence * 100)}%</strong>, {confidenceLabel(draft.confidence)}</p>
            </div>
            <div className="form-group">
              <label htmlFor="abby-reviewer-confidence" className="form-label">Reviewer confidence (0 to 100%, optional)</label>
              <input id="abby-reviewer-confidence" type="number" min={0} max={100} step={1} className="form-input" value={reviewerConfidenceInput} onChange={(e) => { setReviewerConfidenceError(null); setReviewerConfidenceInput(e.target.value); }} />
              {reviewerConfidenceError && <p role="alert" className="form-error">{reviewerConfidenceError}</p>}
            </div>
          </div>
          <div className="form-group">
            <label htmlFor="abby-recommendation" className="form-label">Recommendation</label>
            <textarea id="abby-recommendation" rows={3} value={recommendation} onChange={(e) => setRecommendation(e.target.value)} className="form-input form-textarea" />
          </div>
          <div className="form-group">
            <label htmlFor="abby-rationale" className="form-label">Rationale</label>
            <textarea id="abby-rationale" rows={4} value={rationale} onChange={(e) => setRationale(e.target.value)} className="form-input form-textarea" />
          </div>
          {draft.guideline_references.length > 0 && <p className="form-group"><span className="form-label">Guidelines</span>{draft.guideline_references.join(", ")}</p>}

          {draft.sources.length === 0 && <p role="note" className="notice notice-warning">No outside evidence was looked up for this draft. It rests on the chart and the model's own training, so check it against a primary source.</p>}
          {draft.sources.length > 0 && (
            <fieldset className="form-group">
              <legend className="form-label">Evidence sources</legend>
              <p className="section-note"><span>{acceptedSourceIndices.length} of {draft.sources.length} included</span>{evidenceSummary(draft.evidence_counts) && <span> ({evidenceSummary(draft.evidence_counts)})</span>}</p>
              <ul className="rows">
                {draft.sources.map((src, idx) => {
                  const included = acceptedSourceIndices.includes(idx);
                  return (
                    <li key={`${src.id}-${idx}`} className="row">
                      <input id={`abby-source-${idx}`} type="checkbox" checked={included} onChange={() => toggleSourceIndex(idx)} aria-label={`Include source: ${src.title}`} />
                      <span className="row-main"><a href={src.url} target="_blank" rel="noreferrer" className="link">{src.title}</a></span>
                      <Badge>{src.type}</Badge>
                      {!included && <span className="section-note">Left out</span>}
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          )}

          {recordErr && <p role="alert" className="form-error">{recordErr.message}</p>}
          <label className="form-check">
            <input type="checkbox" checked={evidenceReviewed} onChange={(e) => setEvidenceReviewed(e.target.checked)} />
            I have reviewed the AI-drafted recommendation, rationale, and supporting evidence before recording.
          </label>
          <div className="toolbar" style={{ marginTop: 14 }}>
            <Button variant="primary" onClick={handleRecord} disabled={recordMutation.isPending || !recommendation.trim() || !evidenceReviewed || isExpired}>
              {recordMutation.isPending ? "Recording" : "Confirm & record"}
            </Button>
            <Button variant="ghost" onClick={handleDraft} disabled={draftMutation.isPending || recordMutation.isPending}>Re-draft</Button>
          </div>
        </>
      )}
    </section>
  );
}
