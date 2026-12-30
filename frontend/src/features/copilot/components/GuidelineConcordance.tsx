import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useGuidelineCheck } from "../hooks/useDecisionSupport";
import type { PatientContext } from "../types/decision-support";
import { AdvisoryOutcome, EvidenceList } from "./AdvisoryOutcome";

export function GuidelineConcordance({ patientContext }: { patientContext: PatientContext | null }) {
  const [recommendation, setRecommendation] = useState("");
  const [guideline, setGuideline] = useState("");
  const { mutate, data, isPending, isError } = useGuidelineCheck();
  const result = data?.result;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (patientContext && recommendation.trim()) mutate({ recommendation: recommendation.trim(), patientContext, guideline: guideline.trim() || undefined });
  }

  return (
    <div className="stack">
      <form onSubmit={submit}>
        <div className="form-group">
          <label className="form-label" htmlFor="copilot-recommendation">Recommendation to check</label>
          <textarea id="copilot-recommendation" className="form-input form-textarea" rows={3} value={recommendation} onChange={(event) => setRecommendation(event.target.value)} placeholder="Start osimertinib 80 mg daily after chemoradiation" />
        </div>
        <div className="ask-bar">
          <div className="form-group">
            <label className="form-label" htmlFor="copilot-guideline">Guideline (optional)</label>
            <input id="copilot-guideline" className="form-input" value={guideline} onChange={(event) => setGuideline(event.target.value)} placeholder="NCCN non-small cell lung cancer" />
          </div>
          <Button type="submit" variant="primary" disabled={!patientContext || !recommendation.trim() || isPending}>{isPending ? "Checking" : "Check guidelines"}</Button>
        </div>
      </form>
      <AdvisoryOutcome isPending={isPending} isError={isError} data={data} intro="Compares a recommendation with published guidelines for this patient, and lists the evidence, concerns and alternatives." failure="The guidelines could not be checked." degradedTitle="Guideline check degraded" degradedText="The language model is unavailable; concordance could not be evaluated.">
        {result && (
          <article className="panel">
            <div className="section-head">
              <h3 className="section-title">{result.guideline_referenced}</h3>
              <Badge variant={result.concordant ? "success" : "warning"}>{result.concordant ? "Agrees with the guideline" : "Differs from the guideline"}</Badge>
              <Badge>{result.confidence} confidence</Badge>
            </div>
            <EvidenceList title="Supporting evidence" items={result.supporting_evidence} />
            <EvidenceList title="Concerns" items={result.concerns} />
            {result.alternative_recommendations.length > 0 && (
              <>
                <h4 className="form-label">Alternatives</h4>
                <ul className="rows">
                  {result.alternative_recommendations.map((alternative) => (
                    <li key={alternative} className="row">
                      <span className="row-main">{alternative}</span>
                      <Button size="sm" variant="ghost" onClick={() => setRecommendation(alternative)}>Check this one</Button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </article>
        )}
      </AdvisoryOutcome>
    </div>
  );
}
