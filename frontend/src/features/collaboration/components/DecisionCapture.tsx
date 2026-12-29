import { useState, type FormEvent } from "react";
import {
  ThumbsUp, ThumbsDown, Minus, CheckCircle, XCircle,
  Clock, Gavel, Plus, Send, ChevronDown, ChevronUp, AlertCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useCreateDecision,
  useCastVote,
  useFinalizeDecision,
  useCreateFollowUp,
  useUpdateFollowUpStatus,
} from "../hooks/useDecisions";
import type {
  Decision,
  DecisionType,
  VoteType,
  CreateDecisionData,
  HeartTeamCandidacy,
  BoardReviewData,
} from "../types/decision";

const CARDIAC_HEART_TEAM_SLUG = "cardiac-heart-team-tavr";
const BOARD_REVIEW_MAX_CHARS = 2000;

const CANDIDACY_LABELS: Record<HeartTeamCandidacy, string> = {
  undecided: "Undecided",
  candidate: "Candidate",
  deferred: "Deferred",
  not_candidate: "Not a candidate",
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function extractErrorMessage(error: unknown, fallback: string): string {
  const maybe = error as {
    response?: { data?: { message?: string; errors?: Record<string, string[]> } };
    message?: string;
  };
  const fieldErrors = maybe.response?.data?.errors;
  if (fieldErrors) {
    const first = Object.values(fieldErrors).flat()[0];
    if (first) return first;
  }
  return maybe.response?.data?.message ?? maybe.message ?? fallback;
}

// ── Decision type options ────────────────────────────────────────────────────

const DECISION_TYPES: { value: DecisionType; label: string }[] = [
  { value: "treatment_recommendation", label: "Treatment Recommendation" },
  { value: "diagnostic_workup", label: "Diagnostic Workup" },
  { value: "referral", label: "Referral" },
  { value: "monitoring_plan", label: "Monitoring Plan" },
  { value: "palliative", label: "Palliative" },
  { value: "other", label: "Other" },
];

const STATUS_CONFIG: Record<string, { color: string; icon: typeof Clock }> = {
  proposed:     { color: "#F59E0B", icon: Clock },
  under_review: { color: "#60A5FA", icon: Clock },
  approved:     { color: "#2DD4BF", icon: CheckCircle },
  rejected:     { color: "#F0607A", icon: XCircle },
  deferred:     { color: "#9AA3BA", icon: Clock },
};

const VOTE_CONFIG: Record<VoteType, { label: string; color: string; icon: typeof ThumbsUp }> = {
  agree:    { label: "Agree", color: "#2DD4BF", icon: ThumbsUp },
  disagree: { label: "Disagree", color: "#F0607A", icon: ThumbsDown },
  abstain:  { label: "Abstain", color: "#9AA3BA", icon: Minus },
};

// ── Single decision card ─────────────────────────────────────────────────────

function DecisionCard({
  decision,
}: {
  decision: Decision;
  caseId: number;
}) {
  const castVote = useCastVote();
  const finalize = useFinalizeDecision();
  const createFollowUp = useCreateFollowUp();
  const updateFollowUpStatus = useUpdateFollowUpStatus();

  const [expanded, setExpanded] = useState(false);
  const [followUpTitle, setFollowUpTitle] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const statusCfg = STATUS_CONFIG[decision.status] ?? STATUS_CONFIG.proposed;
  const StatusIcon = statusCfg.icon;

  const summary = decision.votes_summary ?? { agree: 0, disagree: 0, abstain: 0 };
  const totalVotes =
    decision.votes_count ?? summary.agree + summary.disagree + summary.abstain;

  const handleVote = (vote: VoteType) => {
    setFeedback(null);
    castVote.mutate(
      { decisionId: decision.id, data: { vote } },
      {
        onSuccess: () =>
          setFeedback({ type: "success", text: `Vote recorded (${VOTE_CONFIG[vote].label}).` }),
        onError: (err) =>
          setFeedback({
            type: "error",
            text: extractErrorMessage(err, "Unable to record vote. Please try again."),
          }),
      },
    );
  };

  const handleFinalize = (status: "approved" | "deferred" | "rejected") => {
    setFeedback(null);
    finalize.mutate(
      { decisionId: decision.id, status },
      {
        onSuccess: () =>
          setFeedback({ type: "success", text: `Decision marked ${status}.` }),
        onError: (err) =>
          setFeedback({
            type: "error",
            text: extractErrorMessage(err, "Unable to finalize decision. Please try again."),
          }),
      },
    );
  };

  const handleAddFollowUp = (e: FormEvent) => {
    e.preventDefault();
    if (!followUpTitle.trim()) return;
    setFeedback(null);
    createFollowUp.mutate(
      { decisionId: decision.id, data: { title: followUpTitle.trim() } },
      {
        onSuccess: () => {
          setFollowUpTitle("");
          setFeedback({ type: "success", text: "Follow-up task added." });
        },
        onError: (err) =>
          setFeedback({
            type: "error",
            text: extractErrorMessage(err, "Unable to add follow-up task. Please try again."),
          }),
      },
    );
  };

  const handleToggleFollowUp = (followUpId: number, currentStatus: string) => {
    const nextStatus = currentStatus === "completed" ? "pending" : "completed";
    setFeedback(null);
    updateFollowUpStatus.mutate(
      { followUpId, status: nextStatus },
      {
        onSuccess: () =>
          setFeedback({
            type: "success",
            text: `Follow-up marked ${nextStatus}.`,
          }),
        onError: (err) =>
          setFeedback({
            type: "error",
            text: extractErrorMessage(err, "Unable to update follow-up status."),
          }),
      },
    );
  };

  return (
    <div className="rounded-lg border border-[#1C1C48] bg-[#16163A]">
      {/* Header */}
      <div className="flex items-start justify-between p-4">
        <div className="flex-1">
          <div className="mb-1 flex items-center gap-2">
            <StatusIcon size={12} style={{ color: statusCfg.color }} aria-hidden="true" />
            <span
              className="text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: statusCfg.color }}
            >
              {decision.status.replace(/_/g, " ")}
            </span>
            <span className="rounded bg-[#1C1C48] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
              {decision.decision_type.replace(/_/g, " ")}
            </span>
          </div>
          <p className="text-sm font-medium text-[#B4BAC8]">
            {decision.recommendation}
          </p>
          {decision.board_review && (
            <div
              data-testid={`decision-board-review-${decision.id}`}
              className="mt-2.5 rounded-md border border-[#1C1C48] bg-[#10102A] p-2.5 text-xs space-y-1.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Heart Team Review
                </span>
                <span className="rounded-full border border-[#60A5FA]/30 bg-[#60A5FA]/10 px-2 py-0.5 text-[10px] font-medium text-[#60A5FA]">
                  Candidacy: {CANDIDACY_LABELS[decision.board_review.candidacy] ?? decision.board_review.candidacy}
                </span>
              </div>
              {decision.board_review.optimization_plan && (
                <p className="text-[#B4BAC8]">
                  <span className="text-[var(--text-muted)]">Optimization plan: </span>
                  {decision.board_review.optimization_plan}
                </p>
              )}
              {decision.board_review.procedural_plan && (
                <p className="text-[#B4BAC8]">
                  <span className="text-[var(--text-muted)]">Procedural plan: </span>
                  {decision.board_review.procedural_plan}
                </p>
              )}
              {decision.board_review.follow_up_plan && (
                <p className="text-[#B4BAC8]">
                  <span className="text-[var(--text-muted)]">Follow-up plan: </span>
                  {decision.board_review.follow_up_plan}
                </p>
              )}
            </div>
          )}
          {decision.proposer && (
            <p className="mt-1 text-[10px] text-[var(--text-muted)]">
              Proposed by{" "}
              <span className="text-[#7A8298]">{decision.proposer.name}</span>
              {" "}&middot;{" "}
              <span className="font-['IBM_Plex_Mono',monospace]">
                {new Date(decision.created_at).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                })}
              </span>
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse decision details" : "Expand decision details"}
          className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[#1C1C48] hover:text-[#7A8298]"
        >
          {expanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        </button>
      </div>

      {/* Voting bar */}
      <div className="flex flex-wrap items-center gap-3 border-t border-[#1C1C48] px-4 py-3">
        {(Object.entries(VOTE_CONFIG) as Array<[VoteType, typeof VOTE_CONFIG.agree]>).map(
          ([voteType, cfg]) => {
            const Icon = cfg.icon;
            const count = summary[voteType];
            return (
              <button
                key={voteType}
                type="button"
                onClick={() => handleVote(voteType)}
                disabled={castVote.isPending}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50",
                  "border-[#1C1C48] hover:border-[#2A2A60]",
                )}
                style={{ color: cfg.color }}
              >
                <Icon size={12} aria-hidden="true" />
                {cfg.label}
                {count > 0 && (
                  <span className="font-['IBM_Plex_Mono',monospace] text-[10px]">
                    {count}
                  </span>
                )}
              </button>
            );
          },
        )}

        {totalVotes > 0 && (
          <span className="font-['IBM_Plex_Mono',monospace] text-[10px] text-[#7A8298]">
            {totalVotes} vote{totalVotes !== 1 ? "s" : ""}
          </span>
        )}

        {decision.status !== "approved" && decision.status !== "rejected" && (
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleFinalize("approved")}
              disabled={finalize.isPending}
              className="inline-flex items-center gap-1 rounded-lg bg-[#2DD4BF]/10 px-2.5 py-1 text-xs font-semibold text-[#2DD4BF] transition-colors hover:bg-[#2DD4BF]/20 disabled:opacity-50"
            >
              <CheckCircle size={12} aria-hidden="true" />
              Approve
            </button>
            <button
              type="button"
              onClick={() => handleFinalize("deferred")}
              disabled={finalize.isPending}
              className="inline-flex items-center gap-1 rounded-lg border border-[#1C1C48] px-2 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[#2A2A60] hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              Defer
            </button>
            <button
              type="button"
              onClick={() => handleFinalize("rejected")}
              disabled={finalize.isPending}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--critical-bg)] px-2 py-1 text-xs font-medium text-[var(--critical-light)] transition-colors hover:bg-[var(--critical)] hover:text-[#050510] disabled:opacity-50"
            >
              Reject
            </button>
          </div>
        )}
      </div>

      {/* Inline action feedback */}
      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={cn(
            "flex items-center gap-2 border-t border-[#1C1C48] px-4 py-2 text-xs",
            feedback.type === "error"
              ? "bg-[var(--critical-bg)] text-[var(--critical-light)]"
              : "bg-[#2DD4BF]/10 text-[#2DD4BF]",
          )}
        >
          {feedback.type === "error" ? (
            <AlertCircle size={13} aria-hidden="true" className="shrink-0" />
          ) : (
            <CheckCircle size={13} aria-hidden="true" className="shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Expanded section */}
      {expanded && (
        <div className="border-t border-[#1C1C48] px-4 py-3 space-y-3">
          {decision.rationale && (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Rationale
              </p>
              <p className="mt-1 text-xs text-[#7A8298]">{decision.rationale}</p>
            </div>
          )}
          {decision.guideline_reference && (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Guideline Reference
              </p>
              <p className="mt-1 font-['IBM_Plex_Mono',monospace] text-xs text-[#2DD4BF]">
                {decision.guideline_reference}
              </p>
            </div>
          )}

          {/* Follow-ups */}
          {decision.follow_ups && decision.follow_ups.length > 0 && (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Follow-ups
              </p>
              <div className="mt-1 space-y-1">
                {decision.follow_ups.map((fu) => {
                  const isCompleted = fu.status === "completed";
                  return (
                    <div
                      key={fu.id}
                      className="flex items-center gap-2 rounded border border-[#1C1C48] bg-[#10102A] px-2 py-1.5"
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isCompleted}
                        aria-label={
                          isCompleted
                            ? `Mark "${fu.title}" pending`
                            : `Mark "${fu.title}" completed`
                        }
                        disabled={updateFollowUpStatus.isPending}
                        onClick={() => handleToggleFollowUp(fu.id, fu.status)}
                        className={cn(
                          "flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors disabled:opacity-50",
                          isCompleted
                            ? "border-[#2DD4BF] bg-[#2DD4BF]/15 text-[#2DD4BF]"
                            : "border-[#2A2A60] bg-[#16163A] hover:border-[#2DD4BF]",
                        )}
                      >
                        {isCompleted && <CheckCircle size={10} aria-hidden="true" />}
                      </button>
                      <span
                        className={cn(
                          "flex-1 text-xs",
                          isCompleted ? "text-[var(--text-muted)] line-through" : "text-[#B4BAC8]",
                        )}
                      >
                        {fu.title}
                      </span>
                      {fu.assignee && (
                        <span className="text-[10px] text-[#7A8298]">
                          {fu.assignee.name}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Add follow-up */}
          <form onSubmit={handleAddFollowUp} className="flex gap-2">
            <input
              type="text"
              aria-label="Follow-up task title"
              value={followUpTitle}
              onChange={(e) => setFollowUpTitle(e.target.value)}
              placeholder="Add a follow-up task..."
              className="flex-1 rounded-lg border border-[#1C1C48] bg-[#10102A] px-3 py-1.5 text-xs text-[#E8ECF4] placeholder:text-[var(--text-ghost)] focus:border-[#2DD4BF] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Add follow-up"
              disabled={!followUpTitle.trim() || createFollowUp.isPending}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2DD4BF] text-[#0A0A18] transition-colors hover:bg-[#25B8A5] disabled:opacity-50"
            >
              <Plus size={12} aria-hidden="true" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

// ── Propose decision form ────────────────────────────────────────────────────

function ProposeDecisionForm({
  caseId,
  sessionId,
  agendaSessions = [],
  templateSlug,
  onClose,
  onCreated,
}: {
  caseId: number;
  sessionId?: number;
  agendaSessions?: Array<{ id: number; title: string; status: string }>;
  templateSlug?: string | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const isCardiacBoard = templateSlug === CARDIAC_HEART_TEAM_SLUG;
  const createDecision = useCreateDecision();
  const [decisionType, setDecisionType] = useState<DecisionType>("treatment_recommendation");
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [recommendation, setRecommendation] = useState("");
  const [rationale, setRationale] = useState("");
  const [guidelineRef, setGuidelineRef] = useState("");
  const [candidacy, setCandidacy] = useState<HeartTeamCandidacy | "">("");
  const [optimizationPlan, setOptimizationPlan] = useState("");
  const [proceduralPlan, setProceduralPlan] = useState("");
  const [followUpPlan, setFollowUpPlan] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!recommendation.trim()) return;
    setSubmitError(null);

    const resolvedSessionId =
      sessionId ?? (selectedSessionId ? Number(selectedSessionId) : undefined);

    let boardReview: BoardReviewData | undefined;
    if (isCardiacBoard) {
      const optTrimmed = optimizationPlan.trim().slice(0, BOARD_REVIEW_MAX_CHARS);
      const procTrimmed = proceduralPlan.trim().slice(0, BOARD_REVIEW_MAX_CHARS);
      const fuTrimmed = followUpPlan.trim().slice(0, BOARD_REVIEW_MAX_CHARS);
      const hasReviewInput =
        candidacy !== "" || optTrimmed !== "" || procTrimmed !== "" || fuTrimmed !== "";
      if (hasReviewInput) {
        boardReview = {
          candidacy: candidacy || "undecided",
          optimization_plan: optTrimmed || null,
          procedural_plan: procTrimmed || null,
          follow_up_plan: fuTrimmed || null,
        };
      }
    }

    const data: CreateDecisionData = {
      case_id: caseId,
      session_id: resolvedSessionId,
      decision_type: decisionType,
      recommendation: recommendation.trim(),
      rationale: rationale.trim() || undefined,
      guideline_reference: guidelineRef.trim() || undefined,
      ...(boardReview ? { board_review: boardReview } : {}),
    };

    createDecision.mutate(data, {
      onSuccess: () => {
        onCreated();
        onClose();
      },
      onError: (err) => {
        setSubmitError(
          extractErrorMessage(err, "Unable to propose decision. Please try again."),
        );
      },
    });
  };

  return (
    <form onSubmit={handleSubmit} className="rounded-lg border border-[#1C1C48] bg-[#16163A] p-4 space-y-3">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-[#7A8298]">
        Propose Decision
      </h4>

      {submitError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-[var(--critical-border)] bg-[var(--critical-bg)] px-3 py-2 text-xs text-[var(--critical-light)]"
        >
          <AlertCircle size={14} aria-hidden="true" className="shrink-0" />
          <span>{submitError}</span>
        </div>
      )}

      <div className="form-group">
        <label htmlFor="decision-type" className="form-label">
          Type
        </label>
        <select
          id="decision-type"
          value={decisionType}
          onChange={(e) => setDecisionType(e.target.value as DecisionType)}
          className="form-input"
        >
          {DECISION_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {sessionId == null && agendaSessions.length > 0 && (
        <div className="form-group">
          <label htmlFor="decision-session" className="form-label">
            Session (optional)
          </label>
          <select
            id="decision-session"
            value={selectedSessionId}
            onChange={(e) => setSelectedSessionId(e.target.value)}
            className="form-input"
          >
            <option value="">Not linked to a session</option>
            {agendaSessions.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.title} ({s.status})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="form-group">
        <label htmlFor="decision-rec" className="form-label">
          Recommendation
        </label>
        <textarea
          id="decision-rec"
          value={recommendation}
          onChange={(e) => setRecommendation(e.target.value)}
          placeholder="What is the recommendation?"
          rows={3}
          className="form-input resize-none"
          required
        />
      </div>

      <div className="form-group">
        <label htmlFor="decision-rationale" className="form-label">
          Rationale (optional)
        </label>
        <textarea
          id="decision-rationale"
          value={rationale}
          onChange={(e) => setRationale(e.target.value)}
          placeholder="Supporting rationale..."
          rows={2}
          className="form-input resize-none"
        />
      </div>

      <div className="form-group">
        <label htmlFor="decision-guideline" className="form-label">
          Guideline Reference (optional)
        </label>
        <input
          id="decision-guideline"
          type="text"
          value={guidelineRef}
          onChange={(e) => setGuidelineRef(e.target.value)}
          placeholder="e.g., NCCN Guidelines v2.2026"
          className="form-input"
        />
      </div>

      {isCardiacBoard && (
        <fieldset className="space-y-3 rounded-lg border border-[#1C1C48] bg-[#10102A] p-3.5">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Heart Team review (optional)
          </legend>

          <div className="form-group">
            <label htmlFor="decision-candidacy" className="form-label">
              Candidacy
            </label>
            <select
              id="decision-candidacy"
              value={candidacy}
              onChange={(e) => setCandidacy(e.target.value as HeartTeamCandidacy | "")}
              className="form-input"
            >
              <option value="">Not included</option>
              <option value="undecided">Undecided</option>
              <option value="candidate">Candidate</option>
              <option value="deferred">Deferred</option>
              <option value="not_candidate">Not a candidate</option>
            </select>
          </div>

          <div className="form-group">
            <div className="flex items-center justify-between">
              <label htmlFor="decision-optimization-plan" className="form-label">
                Optimization plan (optional)
              </label>
              <span className="text-[10px] font-mono text-[var(--text-muted)]">
                {optimizationPlan.length}/{BOARD_REVIEW_MAX_CHARS}
              </span>
            </div>
            <textarea
              id="decision-optimization-plan"
              value={optimizationPlan}
              onChange={(e) => setOptimizationPlan(e.target.value)}
              maxLength={BOARD_REVIEW_MAX_CHARS}
              rows={2}
              placeholder="Pre-procedural optimization notes..."
              className="form-input resize-none"
            />
          </div>

          <div className="form-group">
            <div className="flex items-center justify-between">
              <label htmlFor="decision-procedural-plan" className="form-label">
                Procedural plan (optional)
              </label>
              <span className="text-[10px] font-mono text-[var(--text-muted)]">
                {proceduralPlan.length}/{BOARD_REVIEW_MAX_CHARS}
              </span>
            </div>
            <textarea
              id="decision-procedural-plan"
              value={proceduralPlan}
              onChange={(e) => setProceduralPlan(e.target.value)}
              maxLength={BOARD_REVIEW_MAX_CHARS}
              rows={2}
              placeholder="Planned procedural approach..."
              className="form-input resize-none"
            />
          </div>

          <div className="form-group">
            <div className="flex items-center justify-between">
              <label htmlFor="decision-followup-plan" className="form-label">
                Follow-up plan (optional)
              </label>
              <span className="text-[10px] font-mono text-[var(--text-muted)]">
                {followUpPlan.length}/{BOARD_REVIEW_MAX_CHARS}
              </span>
            </div>
            <textarea
              id="decision-followup-plan"
              value={followUpPlan}
              onChange={(e) => setFollowUpPlan(e.target.value)}
              maxLength={BOARD_REVIEW_MAX_CHARS}
              rows={2}
              placeholder="Post-decision monitoring and follow-up..."
              className="form-input resize-none"
            />
          </div>
        </fieldset>
      )}

      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-[#222256] bg-[#10102A] px-4 py-2 text-sm text-[#7A8298] transition-colors hover:border-[#2A2A60] hover:text-[#B4BAC8]"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!recommendation.trim() || createDecision.isPending}
          className="inline-flex items-center gap-2 rounded-lg bg-[#2DD4BF] px-4 py-2 text-sm font-semibold text-[#0A0A18] transition-colors hover:bg-[#25B8A5] disabled:opacity-50"
        >
          <Send size={14} aria-hidden="true" />
          {createDecision.isPending ? "Proposing..." : "Propose"}
        </button>
      </div>
    </form>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

interface DecisionCaptureProps {
  caseId: number;
  sessionId?: number;
  agendaSessions?: Array<{ id: number; title: string; status: string }>;
  templateSlug?: string | null;
  decisions: Decision[];
}

export function DecisionCapture({
  caseId,
  sessionId,
  agendaSessions = [],
  templateSlug,
  decisions,
}: DecisionCaptureProps) {
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#B4BAC8]">
          Decisions
          <span className="ml-2 font-['IBM_Plex_Mono',monospace] text-xs text-[var(--text-muted)]">
            ({decisions.length})
          </span>
        </h3>
        {!showForm && (
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setShowForm(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] px-3 py-1.5 text-xs font-semibold text-[#0A0A18] transition-colors hover:bg-[#25B8A5]"
          >
            <Gavel size={12} aria-hidden="true" />
            Propose Decision
          </button>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-3 py-2 text-xs text-[#2DD4BF]"
        >
          <CheckCircle size={13} aria-hidden="true" className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Propose form */}
      {showForm && (
        <ProposeDecisionForm
          caseId={caseId}
          sessionId={sessionId}
          agendaSessions={agendaSessions}
          templateSlug={templateSlug}
          onClose={() => setShowForm(false)}
          onCreated={() => setNotice("Decision proposed.")}
        />
      )}

      {/* Decision list */}
      {decisions.length > 0 ? (
        <div className="space-y-3">
          {decisions.map((d) => (
            <DecisionCard key={d.id} decision={d} caseId={caseId} />
          ))}
        </div>
      ) : (
        !showForm && (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#2A2A60] bg-[#10102A] py-12">
            <Gavel size={24} className="mb-2 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="text-sm text-[#7A8298]">No decisions yet</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Propose a decision to start the consensus process.
            </p>
          </div>
        )
      )}
    </div>
  );
}
