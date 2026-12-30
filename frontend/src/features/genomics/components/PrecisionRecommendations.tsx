import type { PrecisionRecommendation } from "../types";

/** Drugs that Aurora's rules point to for this patient's variants. */
export function PrecisionRecommendations({ recommendations }: { recommendations: PrecisionRecommendation[] }) {
  if (recommendations.length === 0) return null;
  return (
    <section>
      <div className="section-head">
        <h3 className="section-title">Drugs to discuss</h3>
        <span className="section-note">From a fixed gene and drug list. For research use, not a treatment order.</span>
      </div>
      <div className="panel panel-flush"><div className="table-wrap" tabIndex={0} role="region" aria-label="Matched therapies">
        <table className="data-table">
          <thead><tr><th scope="col">Variant</th><th scope="col">Consider</th><th scope="col">Avoid</th><th scope="col">Why</th></tr></thead>
          <tbody>
            {recommendations.map((r) => (
              <tr key={`${r.gene}-${r.variant}`}>
                <td className="strong"><span className="gene">{r.gene}</span> <span className="mono">{r.variant}</span></td>
                <td>{r.drugs_consider.join(", ") || "None"}</td>
                <td>{r.drugs_avoid.join(", ") || "None"}</td>
                <td>{r.rationale}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div></div>
    </section>
  );
}
