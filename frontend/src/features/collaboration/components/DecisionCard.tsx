import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { PatientIdentity } from "@/components/ui/PatientIdentity";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { useCase } from "@/features/cases/hooks/useCases";
import { useIsObserver } from "@/features/cases/hooks/useIsObserver";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate, humanize } from "@/lib/dates";
import { useAuthStore } from "@/stores/authStore";
import { useCastVote, useDecisionVotes, useFinalizeDecision, useUpdateDecision } from "../hooks/useDecisions";
import { DECISION_TYPES, DECISION_URGENCIES, isFinal } from "../options";
import type { BoardReviewData, Decision, DecisionType, VoteType } from "../types/decision";
import { FollowUpList } from "./FollowUpList";

const VOTES: { value: VoteType; label: string }[] = [{ value: "agree", label: "Agree" }, { value: "disagree", label: "Disagree" }, { value: "abstain", label: "Abstain" }];
const OUTCOMES = [{ status: "approved", label: "Approve" }, { status: "deferred", label: "Defer" }, { status: "rejected", label: "Reject" }] as const;
type FinalOutcome = "approved" | "rejected";

/** A tally refresh alone leaves the proposed clinical content unchanged. */
function sameProposal(before: Decision, after: Decision) {
  return before.id === after.id && before.case_id === after.case_id && before.patient_id === after.patient_id &&
    before.status === after.status && before.decision_type === after.decision_type && before.urgency === after.urgency &&
    before.recommendation === after.recommendation && before.rationale === after.rationale &&
    before.guideline_reference === after.guideline_reference &&
    before.board_review?.candidacy === after.board_review?.candidacy &&
    before.board_review?.optimization_plan === after.board_review?.optimization_plan &&
    before.board_review?.procedural_plan === after.board_review?.procedural_plan &&
    before.board_review?.follow_up_plan === after.board_review?.follow_up_plan;
}

/** A vote can be updated. Approval and rejection end voting for everyone. */
function ReviewOutcome({ decision, outcome, current, onClose, onConfirm }: {
  decision: Decision;
  outcome: FinalOutcome;
  current: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const record = useCase(decision.case_id);
  const observing = useIsObserver(record.data);
  const verified = record.data?.id === decision.case_id &&
    (decision.patient_id === undefined || decision.patient_id === record.data.patient_id);
  const allowed = verified && !record.isError && !record.isFetching && !observing && current;
  const approving = outcome === "approved";
  return (
    <Modal open onClose={onClose} title={approving ? "Approve decision?" : "Reject decision?"}
      footer={(
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className={approving ? "btn btn-primary" : "btn btn-danger"} disabled={!allowed}
            aria-describedby={allowed ? "outcome-case outcome-identity outcome-consequence" : undefined} onClick={onConfirm}>
            {approving ? "Confirm approval" : "Confirm rejection"}
          </button>
        </>
      )}>
      <div className="stack">
        {!current && <p className="notice notice-warning" role="alert">The decision changed. Close this window and review it again.</p>}
        {record.isLoading && <p role="status">Checking the linked case…</p>}
        {(record.isError || (!record.isLoading && !verified)) && (
          <QueryErrorState message="Unable to verify the case and patient. Reload before continuing." onRetry={() => record.refetch()} isRetrying={record.isFetching} />
        )}
        {record.data && verified && !record.isError && (
          <>
            <h3 id="outcome-case" className="section-title">{record.data.title}</h3>
            {record.data.patient ? <PatientIdentity id="outcome-identity" variant="confirmation" patient={record.data.patient} />
              : <p id="outcome-identity" className="section-note">No patient is linked to this case.</p>}
            {observing && <p role="alert" className="notice notice-warning">You are an observer on this case.</p>}
          </>
        )}
        <p className="decision-text">{decision.recommendation}</p>
        <p id="outcome-consequence" className="notice notice-warning">Marking this recommendation {outcome} closes voting and editing. A change requires a new decision.</p>
      </div>
    </Modal>
  );
}

function tally(decision: Decision) {
  if (decision.votes_summary) return decision.votes_summary;
  const count = (vote: VoteType) => (decision.votes ?? []).filter((v) => v.vote === vote).length;
  return { agree: count("agree"), disagree: count("disagree"), abstain: count("abstain") };
}

function BoardReview({ id, review }: { id: number; review: BoardReviewData }) {
  const plans = [["Optimization plan", review.optimization_plan], ["Procedural plan", review.procedural_plan], ["Follow-up plan", review.follow_up_plan]];
  return (
    <div className="section-note" data-testid={`decision-board-review-${id}`} style={{ marginTop: 10 }}>
      <p>Candidacy: {humanize(review.candidacy)}</p>
      {plans.map(([label, text]) => text && <p key={label}>{label}: {text}</p>)}
    </div>
  );
}

function EditForm({ decision, onDone, onFail }: { decision: Decision; onDone: (saved: boolean) => void; onFail: (error: unknown) => void }) {
  const update = useUpdateDecision();
  const [recommendation, setRecommendation] = useState(decision.recommendation);
  const [rationale, setRationale] = useState(decision.rationale ?? "");
  const [guideline, setGuideline] = useState(decision.guideline_reference ?? "");
  const [type, setType] = useState<DecisionType>(decision.decision_type);
  const [urgency, setUrgency] = useState(decision.urgency);
  const id = `edit-decision-${decision.id}`;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    update.mutate({ id: decision.id, data: { recommendation: recommendation.trim(), rationale: rationale.trim() || null, guideline_reference: guideline.trim() || null, decision_type: type, urgency } },
      { onSuccess: () => onDone(true), onError: onFail });
  };
  return (
    <form className="wide" onSubmit={submit}>
      <div className="form-group"><label className="form-label" htmlFor={`${id}-rec`}>Recommendation text</label><textarea id={`${id}-rec`} className="form-input form-textarea" required value={recommendation} onChange={(e) => setRecommendation(e.target.value)} /></div>
      <div className="form-group"><label className="form-label" htmlFor={`${id}-why`}>Rationale</label><textarea id={`${id}-why`} className="form-input form-textarea" value={rationale} onChange={(e) => setRationale(e.target.value)} /></div>
      <div className="form-grid">
        <div className="form-group"><label className="form-label" htmlFor={`${id}-type`}>Type</label><select id={`${id}-type`} className="form-input form-select" value={type} onChange={(e) => setType(e.target.value as DecisionType)}>
          {[...new Set([...DECISION_TYPES, type])].map((t) => <option key={t} value={t}>{humanize(t)}</option>)}</select></div>
        <div className="form-group"><label className="form-label" htmlFor={`${id}-urgency`}>Urgency</label><select id={`${id}-urgency`} className="form-input form-select" value={urgency} onChange={(e) => setUrgency(e.target.value)}>
          {DECISION_URGENCIES.map((u) => <option key={u} value={u}>{humanize(u)}</option>)}</select></div>
        <div className="form-group"><label className="form-label" htmlFor={`${id}-guide`}>Guideline reference</label><input id={`${id}-guide`} className="form-input" maxLength={255} value={guideline} onChange={(e) => setGuideline(e.target.value)} /></div>
      </div>
      <div className="case-composer-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDone(false)}>Cancel</button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={!recommendation.trim() || update.isPending}>Save decision</button>
      </div>
    </form>
  );
}

function VoteList({ decision }: { decision: Decision }) {
  const votes = useDecisionVotes(decision.id);
  const shown = votes.data ?? decision.votes ?? [];
  return (
    <section aria-label="Votes">
      <h4 className="case-subhead">Votes</h4>
      {votes.isError && <p className="form-error">Unable to load who voted.</p>}
      {votes.isSuccess && shown.length === 0 && <p className="section-note">No one has voted yet.</p>}
      <ul className="rows">
        {shown.map((v) => (
          <li key={v.id} style={{ padding: "8px 0" }}>
            <span className="row-title">{v.user?.name ?? "Former member"}, {humanize(v.vote).toLowerCase()}</span>
            {v.comment && <span className="row-meta">{v.comment}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

interface Props {
  decision: Decision;
  /** Names the case, for lists that mix cases. */
  showCase?: boolean;
  /** Shows votes and follow-up without the expand control. */
  alwaysOpen?: boolean;
  /** An observer reads the decision without voting on it or changing it. */
  observing?: boolean;
}

export function DecisionCard({ decision, showCase = false, alwaysOpen = false, observing = false }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [review, setReview] = useState<{ outcome: FinalOutcome; decision: Decision } | null>(null);
  const [comment, setComment] = useState("");
  const [notice, setNotice] = useState<{ message: string | null; error?: string }>({ message: null });
  const open = alwaysOpen || expanded;
  const userId = useAuthStore((s) => s.user?.id);
  const votes = useDecisionVotes(open ? decision.id : 0);
  const mine = (votes.data ?? decision.votes ?? []).find((v) => v.user_id === userId)?.vote;
  const vote = useCastVote();
  const finalize = useFinalizeDecision();
  const status = finalize.data && isFinal(finalize.data.status) ? finalize.data.status : decision.status;
  const final = isFinal(status);
  const canAct = !final && !observing;
  const counts = tally(decision);
  const total = decision.votes_count ?? counts.agree + counts.disagree + counts.abstain;
  const report = (message: string | null, error?: string) => setNotice({ message, error });
  const fail = (fallback: string) => (error: unknown) => report(null, apiErrorMessage(error, fallback));

  const castVote = (value: VoteType) => vote.mutate(
    { decisionId: decision.id, data: { vote: value, ...(comment.trim() ? { comment: comment.trim() } : {}) } },
    { onSuccess: () => { setComment(""); report("Vote recorded"); }, onError: fail("Unable to record your vote. Please try again.") },
  );
  const decide = (status: (typeof OUTCOMES)[number]["status"]) => finalize.mutate({ decisionId: decision.id, status },
    { onSuccess: () => report(`Decision marked ${status}`), onError: fail("Unable to change the decision. Please try again.") });

  return (
    <article className="decision" aria-label={decision.recommendation}>
      <div className="meta-line">
        <StateBadge value={status} />
        {decision.urgency !== "routine" && <StateBadge value={decision.urgency} />}
        <span>{humanize(decision.decision_type)}</span>
        {showCase && <Link className="link" to={`/cases/${decision.case_id}?tab=decisions`}>{decision.clinical_case?.title ?? "Open the case"}</Link>}
      </div>
      <p className="decision-text">{decision.recommendation}</p>
      {decision.rationale && <p className="decision-why">{decision.rationale}</p>}
      <p className="section-note" style={{ marginTop: 6 }}>
        {[`Proposed ${formatDate(decision.created_at)}${decision.proposer ? ` by ${decision.proposer.name}` : ""}`,
          decision.finalized_at && final ? `${decision.status} ${formatDate(decision.finalized_at)}` : null].filter(Boolean).join(", ")}
        {decision.guideline_reference && <>. Guideline: {decision.guideline_reference}</>}
      </p>
      {decision.board_review && <BoardReview id={decision.id} review={decision.board_review} />}

      <div className="decision-bar">
        {canAct && (
          <div className="vote-controls">
            <span className="section-note">Your vote</span>
            <div className="segmented" role="group" aria-label="Your vote">
              {VOTES.map((v) => <button key={v.value} type="button" aria-pressed={mine === v.value} disabled={vote.isPending || finalize.isPending} onClick={() => castVote(v.value)}>{v.label} {counts[v.value]}</button>)}
            </div>
            <span className="section-note">{total} {total === 1 ? "vote" : "votes"}</span>
          </div>
        )}
        {!canAct && <span className="section-note">{counts.agree} agreed, {counts.disagree} disagreed, {counts.abstain} abstained</span>}
        {canAct && (
          <div className="outcome-controls" role="group" aria-label="Board outcome">
            <span className="section-note">Board outcome</span>
            {OUTCOMES.filter((o) => o.status !== decision.status).map(({ status, label }) => (
              <button key={status} type="button" className={status === "rejected" ? "btn btn-danger btn-sm" : "btn btn-secondary btn-sm"}
                disabled={finalize.isPending || vote.isPending || editing} aria-haspopup={status === "deferred" ? undefined : "dialog"}
                onClick={() => status === "deferred" ? decide(status) : setReview({ outcome: status, decision })}>{label}</button>
            ))}
          </div>
        )}
        {canAct && open && !editing && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Edit decision</button>}
        {!alwaysOpen && (
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: "auto" }} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? "Hide details" : `Votes and follow-up${decision.follow_ups?.length ? ` (${decision.follow_ups.length})` : ""}`}
          </button>
        )}
      </div>
      {review && (
        <ReviewOutcome
          outcome={review.outcome} decision={review.decision}
          current={canAct && sameProposal(review.decision, decision)}
          onClose={() => setReview(null)} onConfirm={() => { setReview(null); decide(review.outcome); }}
        />
      )}
      {notice.message && <p className="section-note" role="status" style={{ marginTop: 8 }}>{notice.message}</p>}
      {notice.error && <p className="form-error" role="alert">{notice.error}</p>}

      {open && (
        <div className="decision-more">
          {editing && canAct && <EditForm decision={decision} onFail={fail("Unable to save the decision. Please try again.")} onDone={(saved) => { setEditing(false); if (saved) report("Decision updated"); }} />}
          <div>
            <VoteList decision={decision} />
            {canAct && (
              <div className="form-group" style={{ marginTop: 10 }}>
                <label className="form-label" htmlFor={`vote-comment-${decision.id}`}>Comment with your vote (optional)</label>
                <textarea id={`vote-comment-${decision.id}`} className="form-input form-textarea" style={{ minHeight: 60 }} value={comment} onChange={(e) => setComment(e.target.value)} />
                <p className="form-helper">Write it first, then choose Agree, Disagree or Abstain.</p>
              </div>
            )}
          </div>
          <FollowUpList decision={decision} report={report} />
        </div>
      )}
    </article>
  );
}
