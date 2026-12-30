import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { humanize } from "@/lib/dates";
import { usePrognosticScores } from "../hooks/useDecisionSupport";
import type { PatientContext, PrognosticScore } from "../types/decision-support";
import { AdvisoryOutcome } from "./AdvisoryOutcome";

const RISK: Record<PrognosticScore["category"], "success" | "warning" | "critical"> = { low_risk: "success", intermediate: "warning", high_risk: "critical" };

export function PrognosisPanel({ patientContext }: { patientContext: PatientContext | null }) {
  const { mutate, data, isPending, isError } = usePrognosticScores();
  return (
    <div className="stack">
      <div><Button variant="primary" disabled={!patientContext || isPending} onClick={() => patientContext && mutate(patientContext)}>{isPending ? "Computing" : "Compute prognostic scores"}</Button></div>
      <AdvisoryOutcome isPending={isPending} isError={isError} data={data} intro="Computes rule-based scores from the patient's recorded conditions, medications, age and sex, and adds the model's reading of the risk." failure="The scores could not be computed." degradedTitle="Prognostic scoring degraded" degradedText="The language model is unavailable; advisory risk stratification could not be completed.">
        {data && data.ai_status !== "degraded" && data.scores.length === 0 && <p>No score applies to what is recorded for this patient.</p>}
        {data && data.scores.length > 0 && (
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Score components">
            <table className="data-table">
              <thead><tr><th>Score</th><th className="right">Value</th><th>Risk</th><th>Reading</th><th>Inputs</th></tr></thead>
              <tbody>
                {data.scores.map((score) => (
                  <tr key={score.score_name}>
                    <td className="strong">{score.score_name}</td>
                    <td className="right num">{score.value}</td>
                    <td><Badge variant={RISK[score.category] ?? "default"}>{humanize(score.category)}</Badge></td>
                    <td>{score.interpretation}</td>
                    <td>{Object.entries(score.components ?? {}).map(([name, value]) => `${humanize(name)} ${value}`).join(", ") || "Not given"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdvisoryOutcome>
    </div>
  );
}
