import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useRareDiseaseMatch } from "../hooks/useDecisionSupport";
import type { PatientContext } from "../types/decision-support";
import { AdvisoryOutcome, EvidenceList } from "./AdvisoryOutcome";

export function RareDiseasePanel({ patientContext }: { patientContext: PatientContext | null }) {
  const [text, setText] = useState("");
  const { mutate, data, isPending, isError } = useRareDiseaseMatch();
  const symptoms = [...new Set(text.split("\n").map((line) => line.trim()).filter(Boolean))];

  function submit(event: FormEvent) {
    event.preventDefault();
    if (patientContext && symptoms.length > 0) mutate({ symptoms, patientContext });
  }

  return (
    <div className="stack">
      <form onSubmit={submit}>
        <div className="form-group">
          <label className="form-label" htmlFor="copilot-features">Findings, one per line</label>
          <textarea id="copilot-features" className="form-input form-textarea" rows={5} value={text} onChange={(event) => setText(event.target.value)} placeholder={"Ectopia lentis\nAortic root dilation"} />
        </div>
        <Button type="submit" variant="primary" disabled={!patientContext || symptoms.length === 0 || isPending}>{isPending ? "Matching" : "Suggest diagnoses"}</Button>
      </form>
      <AdvisoryOutcome isPending={isPending} isError={isError} data={data} intro="Suggests rare diseases that could explain the findings, with what fits, what would tell them apart, and which tests to consider." failure="The diagnoses could not be suggested." degradedTitle="Rare disease matching degraded" degradedText="The language model is unavailable, so no diagnosis was considered. An empty result does not rule anything out.">
        {data?.ai_status !== "degraded" && data?.matches.length === 0 && <p className="section-note">The model suggested no diagnosis. That does not rule out a rare disease.</p>}
        {data?.matches.map((match) => (
          <article key={match.disease_name} className="panel">
            <div className="section-head">
              <h3 className="section-title">{match.disease_name}</h3>
              <Badge>{match.confidence} confidence</Badge>
              {match.omim_id && <span className="section-note">OMIM {match.omim_id.replace(/^OMIM:?\s*/i, "")}, check this number</span>}
            </div>
            <EvidenceList title="Findings that fit" items={match.matching_features} />
            <EvidenceList title="What would tell it apart" items={match.distinguishing_features} />
            <EvidenceList title="Suggested workup" items={match.recommended_workup} />
            <EvidenceList title="Genetic testing" items={match.genetic_testing} />
          </article>
        ))}
      </AdvisoryOutcome>
    </div>
  );
}
