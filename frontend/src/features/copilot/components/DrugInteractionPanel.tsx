import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { humanize } from "@/lib/dates";
import { useDrugInteractionCheck } from "../hooks/useDecisionSupport";
import type { DrugInteraction } from "../types/decision-support";
import { AdvisoryOutcome } from "./AdvisoryOutcome";

const SEVERITY: Record<DrugInteraction["severity"], "critical" | "warning" | "default"> = { major: "critical", moderate: "warning", minor: "default" };

export function DrugInteractionPanel({ currentMedications }: { currentMedications: string[] }) {
  const [proposed, setProposed] = useState("");
  const { mutate, data, isPending, isError } = useDrugInteractionCheck();
  const enough = currentMedications.length + (proposed.trim() ? 1 : 0) >= 2;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (enough) mutate({ medications: currentMedications, proposedMedication: proposed.trim() || undefined });
  }

  return (
    <div className="stack">
      <div>
        <h3 className="form-label">Medications on record ({currentMedications.length})</h3>
        <p>{currentMedications.length > 0 ? currentMedications.join(", ") : "None recorded for this patient."}</p>
      </div>
      <form className="ask-bar" onSubmit={submit}>
        <div className="form-group">
          <label className="form-label" htmlFor="copilot-proposed">Medication to add (optional)</label>
          <input id="copilot-proposed" className="form-input" value={proposed} onChange={(event) => setProposed(event.target.value)} placeholder="Osimertinib" />
        </div>
        <Button type="submit" variant="primary" disabled={!enough || isPending}>{isPending ? "Checking" : "Check interactions"}</Button>
      </form>
      <AdvisoryOutcome isPending={isPending} isError={isError} data={data} intro="Checks the recorded medications against each other and against one you are thinking of adding. It needs at least two medications." failure="The interactions could not be checked." degradedTitle="Interaction check degraded" degradedText="The language model is unavailable. Do not treat an empty result as absence of drug interactions.">
        {data && data.ai_status !== "degraded" && data.interactions.length === 0 && <p>The model named no interaction. Confirm with a pharmacist or a drug reference.</p>}
        {data?.interactions.map((item) => (
          <article key={`${item.drug_a}-${item.drug_b}`} className="panel">
            <div className="section-head">
              <h3 className="section-title">{item.drug_a} and {item.drug_b}</h3>
              <Badge variant={SEVERITY[item.severity] ?? "default"}>{humanize(item.severity)}</Badge>
            </div>
            <dl className="definition">
              <dt>Mechanism</dt><dd>{item.mechanism}</dd>
              <dt>What it means</dt><dd>{item.clinical_significance}</dd>
              <dt>Recommendation</dt><dd>{item.recommendation}</dd>
            </dl>
          </article>
        ))}
      </AdvisoryOutcome>
    </div>
  );
}
