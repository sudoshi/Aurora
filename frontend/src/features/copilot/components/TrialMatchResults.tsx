import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useTrialMatch } from "../hooks/useDecisionSupport";
import type { PatientContext } from "../types/decision-support";
import { AdvisoryOutcome, EvidenceList } from "./AdvisoryOutcome";

export function TrialMatchResults({ patientContext }: { patientContext: PatientContext | null }) {
  const [focus, setFocus] = useState("");
  const { mutate, data, isPending, isError } = useTrialMatch();
  const suggestions = data?.suggestions ?? [];

  function submit(event: FormEvent) {
    event.preventDefault();
    if (patientContext) mutate({ patientContext, conditionFocus: focus.trim() || undefined });
  }

  return (
    <div className="stack">
      <form className="ask-bar" onSubmit={submit}>
        <div className="form-group">
          <label className="form-label" htmlFor="copilot-trial-focus">Condition to focus on (optional)</label>
          <input id="copilot-trial-focus" className="form-input" value={focus} onChange={(event) => setFocus(event.target.value)} placeholder="Stage III NSCLC, EGFR mutation" />
        </div>
        <Button type="submit" variant="primary" disabled={!patientContext || isPending}>{isPending ? "Matching" : "Match clinical trials"}</Button>
      </form>
      <AdvisoryOutcome isPending={isPending} isError={isError} data={data} intro="Suggests kinds of trials that fit the patient's conditions and treatments, with the criteria met and the likely exclusions." failure="The trial matches could not be loaded." degradedTitle="AI trial matching degraded" degradedText="The language model is currently unavailable. No model-derived trial matches were produced.">
        {data?.ai_status !== "degraded" && suggestions.length === 0 && <p className="section-note">No trial type matched. Try another condition.</p>}
        {suggestions.map((trial) => (
          <article key={trial.trial_type} className="panel">
            <div className="section-head"><h3 className="section-title">{trial.trial_type}</h3><Badge>{trial.confidence} confidence</Badge></div>
            <p>{trial.rationale}</p>
            <EvidenceList title="Criteria met" items={trial.key_criteria_met} />
            <EvidenceList title="Possible exclusions" items={trial.potential_exclusions} />
          </article>
        ))}
      </AdvisoryOutcome>
    </div>
  );
}
