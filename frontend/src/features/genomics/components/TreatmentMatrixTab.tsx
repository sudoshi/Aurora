import { useMemo, useState, type CSSProperties } from "react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useDebounce } from "@/hooks/useDebounce";
import { useTreatmentMatrix, type MatrixRow } from "../hooks/useAnalysis";

const FIRST_ROWS = 20;
/** Limit of the analysis endpoint. */
const MAX_GENES = 20;

function Matrix({ rows }: { rows: MatrixRow[] }) {
  const [all, setAll] = useState(false);
  const genes = [...new Set(rows.map((r) => r.gene))].sort();
  const cells = new Map(rows.map((r) => [`${r.gene}|${r.drug}`, r]));
  const exposed = new Map<string, number>();
  rows.forEach((r) => exposed.set(r.drug, (exposed.get(r.drug) ?? 0) + r.n));
  const drugs = [...exposed.keys()].sort((a, b) => exposed.get(b)! - exposed.get(a)! || a.localeCompare(b));
  const shown = all ? drugs : drugs.slice(0, FIRST_ROWS);
  const noDeaths = rows.every((r) => r.event_rate === 0);

  return (
    <div className="stack">
      {noDeaths && <p role="note">Every cell shows a 0% recorded event rate: no death is recorded after any of these drugs was started.</p>}
      <div className="table-wrap neo-well chart-well" tabIndex={0} role="region" aria-label="Recorded deaths by drug and gene">
        <table className="heat">
          <thead><tr><th scope="col">Drug</th>{genes.map((g) => <th key={g} scope="col"><span className="gene">{g}</span></th>)}</tr></thead>
          <tbody>
            {shown.map((drug) => (
              <tr key={drug}>
                <th scope="row">{drug}</th>
                {genes.map((gene) => {
                  const cell = cells.get(`${gene}|${drug}`);
                  if (!cell) return <td key={gene} className="is-empty"><span className="sr-only">No patient</span></td>;
                  const rate = `${Math.round(cell.event_rate * 100)}%`;
                  return <td key={gene} style={{ "--heat": cell.event_rate } as CSSProperties} title={`${drug} with a ${gene} variant: ${rate} of ${cell.n} patients have a recorded death`}>{rate} of {cell.n}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {drugs.length > FIRST_ROWS && <p><button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `Show all ${drugs.length} drugs`}</button></p>}
    </div>
  );
}

export function TreatmentMatrixTab() {
  const [text, setText] = useState("TP53, BRCA1, BRCA2, EGFR");
  const settled = useDebounce(text, 350);
  const genes = useMemo(() => [...new Set(settled.split(/[\s,]+/).map((g) => g.trim().toUpperCase()).filter(Boolean))].slice(0, MAX_GENES), [settled]);
  const query = useTreatmentMatrix(genes);

  return (
    <div className="stack">
      <div className="form-group max-w-xl">
        <label className="form-label" htmlFor="analysis-genes">Genes, separated by commas</label>
        <input id="analysis-genes" className="form-input" value={text} aria-describedby="analysis-genes-help" onChange={(e) => setText(e.target.value)} />
        <p id="analysis-genes-help" className="form-helper">Up to {MAX_GENES} genes.</p>
      </div>
      <p className="prose">Each cell gives the share of patients with a recorded variant in the gene who died after starting the drug, and how many took it. It describes these records and does not infer treatment effectiveness.</p>
      {query.isError ? <QueryErrorState message="Unable to load the treatment matrix. Please try again." onRetry={() => void query.refetch()} isRetrying={query.isFetching} />
        : genes.length === 0 ? <p className="row-meta">Enter at least one gene.</p>
        : !query.data ? <div className="skeleton skeleton-card" role="status" aria-label="Loading treatment matrix" />
        : query.data.length === 0 ? <p className="row-meta">No patient with a variant in these genes has a recorded drug.</p>
        : <div className="panel"><Matrix rows={query.data} /></div>}
    </div>
  );
}
