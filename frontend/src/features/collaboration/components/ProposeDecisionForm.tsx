import { useState, type FormEvent } from "react";
import { apiErrorMessage } from "@/lib/api-error";
import { humanize } from "@/lib/dates";
import { useCreateDecision } from "../hooks/useDecisions";
import { CANDIDACIES, DECISION_TYPES, DECISION_URGENCIES } from "../options";
import type { DecisionType, HeartTeamCandidacy } from "../types/decision";

const HEART_TEAM = "cardiac-heart-team-tavr";
const PLANS = [
  { key: "optimization_plan", id: "decision-optimization-plan", label: "Optimization plan" },
  { key: "procedural_plan", id: "decision-procedural-plan", label: "Procedural plan" },
  { key: "follow_up_plan", id: "decision-followup-plan", label: "Follow-up plan" },
] as const;

interface Props {
  caseId: number;
  agendaSessions?: { id: number; title: string; status: string }[];
  /** Set when proposing from inside a session. */
  sessionId?: number;
  onEdit?: () => void;
  templateSlug?: string | null;
  onProposed: () => void;
  onCancel: () => void;
}

export function ProposeDecisionForm({ caseId, agendaSessions = [], sessionId, templateSlug, onEdit, onProposed, onCancel }: Props) {
  const create = useCreateDecision();
  const [type, setType] = useState<DecisionType>("treatment_recommendation");
  const [urgency, setUrgency] = useState("routine");
  const [session, setSession] = useState(sessionId ? String(sessionId) : "");
  const [recommendation, setRecommendation] = useState("");
  const [rationale, setRationale] = useState("");
  const [guideline, setGuideline] = useState("");
  const [candidacy, setCandidacy] = useState<HeartTeamCandidacy | "">("");
  const [plans, setPlans] = useState<Record<string, string>>({});
  const isHeartTeam = templateSlug === HEART_TEAM;
  const planned = Object.fromEntries(Object.entries(plans).flatMap(([key, value]) => (value.trim() ? [[key, value.trim()]] : [])));
  const hasReview = isHeartTeam && (candidacy !== "" || Object.keys(planned).length > 0);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (create.isPending || !recommendation.trim()) return;
    create.mutate({
      case_id: caseId, decision_type: type, urgency, recommendation: recommendation.trim(),
      ...(session ? { session_id: Number(session) } : {}),
      ...(rationale.trim() ? { rationale: rationale.trim() } : {}),
      ...(guideline.trim() ? { guideline_reference: guideline.trim() } : {}),
      ...(hasReview ? { board_review: { candidacy: candidacy || "undecided", ...planned } } : {}),
    }, { onSuccess: onProposed });
  };

  return (
    <form className="panel" onSubmit={submit} onChange={onEdit} aria-labelledby="propose-title" aria-busy={create.isPending}>
      <h3 className="section-title" id="propose-title" style={{ marginBottom: 12 }}>Propose a decision</h3>
      <div className="form-group">
        <label className="form-label" htmlFor="decision-rec">Recommendation</label>
        <textarea id="decision-rec" className="form-input form-textarea" autoFocus={!sessionId} required placeholder="What is the recommendation?" value={recommendation} onChange={(e) => setRecommendation(e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="decision-rationale">Rationale</label>
        <textarea id="decision-rationale" className="form-input form-textarea" placeholder="Supporting rationale..." value={rationale} onChange={(e) => setRationale(e.target.value)} />
      </div>
      <div className="form-grid">
        <div className="form-group">
          <label className="form-label" htmlFor="decision-type">Type</label>
          <select id="decision-type" className="form-input form-select" value={type} onChange={(e) => setType(e.target.value as DecisionType)}>
            {DECISION_TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="decision-urgency">Urgency</label>
          <select id="decision-urgency" className="form-input form-select" value={urgency} onChange={(e) => setUrgency(e.target.value)}>
            {DECISION_URGENCIES.map((u) => <option key={u} value={u}>{humanize(u)}</option>)}
          </select>
        </div>
        {!sessionId && (
          <div className="form-group">
            <label className="form-label" htmlFor="decision-session">Session (optional)</label>
            <select id="decision-session" className="form-input form-select" value={session} onChange={(e) => setSession(e.target.value)}>
              <option value="">No session</option>
              {agendaSessions.map((s) => <option key={s.id} value={s.id}>{s.title} ({humanize(s.status).toLowerCase()})</option>)}
            </select>
          </div>
        )}
        <div className="form-group">
          <label className="form-label" htmlFor="decision-guideline">Guideline reference (optional)</label>
          <input id="decision-guideline" className="form-input" maxLength={255} value={guideline} onChange={(e) => setGuideline(e.target.value)} />
        </div>
      </div>
      {isHeartTeam && (
        <fieldset>
          <legend className="case-subhead">Heart Team review (optional)</legend>
          <div className="form-grid">
            <div className="form-group">
              <label className="form-label" htmlFor="decision-candidacy">Candidacy</label>
              <select id="decision-candidacy" className="form-input form-select" value={candidacy} onChange={(e) => setCandidacy(e.target.value as HeartTeamCandidacy | "")}>
                <option value="">Not recorded</option>
                {CANDIDACIES.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
              </select>
            </div>
            {PLANS.map((plan) => (
              <div className="form-group" key={plan.key}>
                <label className="form-label" htmlFor={plan.id}>{plan.label}</label>
                <textarea id={plan.id} className="form-input form-textarea" maxLength={2000} value={plans[plan.key] ?? ""} onChange={(e) => setPlans({ ...plans, [plan.key]: e.target.value })} />
              </div>
            ))}
          </div>
        </fieldset>
      )}
      {create.isError && <p className="form-error" role="alert">{apiErrorMessage(create.error, "Unable to propose the decision. Please try again.")}</p>}
      <div className="case-composer-actions">
        <button type="button" className="btn btn-ghost" disabled={create.isPending} onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={!recommendation.trim() || create.isPending}>{create.isPending ? "Proposing…" : "Propose"}</button>
      </div>
    </form>
  );
}
