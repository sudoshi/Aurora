import { sexLabel } from "@/config/clinical";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PatientAutocomplete } from "@/components/ui/PatientAutocomplete";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useRoster } from "@/features/workspace/api";
import apiClient from "@/lib/api-client";
import { humanize } from "@/lib/dates";
import { patientIdentifier, patientName } from "@/lib/patientLabel";
import { BarList } from "../components/BarList";
import { Call } from "../components/Call";
import { usePatientLabels } from "@/features/workspace/usePatientLabels";
import { formatFraction, formatLocus } from "../utils/variantClassification";

interface BoardVariant {
  id: number;
  gene: string | null;
  variant?: string | null;
  hgvs_p: string | null;
  hgvs_c: string | null;
  variant_type: string | null;
  /** Actionability tier. */
  variant_class: string | null;
  clinical_significance?: string | null;
  clinvar_significance: string | null;
  allele_frequency: number | null;
  zygosity: string | null;
  chromosome: string | null;
  position: number | null;
}

interface Board {
  person_id: number;
  variants: BoardVariant[];
  truncated?: boolean;
  demographics: Record<string, string | number> | null;
  actionable_genes: string[];
  similar_patients: { gene: string; n_similar: number; median_survival_days: number | null; event_rate: number }[];
  drug_patterns: { drug: string; n: number; pct: number }[];
  evidence_summary: string;
}

function useBoard(patientId: number | null) {
  return useQuery({
    queryKey: ["genomics", "tumor-board", patientId],
    queryFn: async () => (await apiClient.get<{ data: Board }>(`/genomics/tumor-board/${patientId}`)).data.data,
    select: (board) => {
      if (board.person_id !== patientId) throw new Error("The panel does not match the selected patient.");
      return board;
    },
    enabled: patientId !== null,
  });
}

function PatientPicks({ onPick }: { onPick: (id: number) => void }) {
  const { data } = useRoster();
  const patients = (data ?? []).filter((p) => p.counts.genomic).sort((a, b) => b.counts.genomic! - a.counts.genomic!);
  if (patients.length === 0) return null;
  return (
    <section>
      <div className="section-head"><h2 className="section-title">Patients with recorded variants</h2></div>
      <div className="panel panel-flush">
        <ul className="rows">
          {patients.map((p) => (
            <li key={p.id}>
              <button type="button" className="row" onClick={() => onPick(p.id)}>
                <span className="row-main"><span className="row-title">{patientName(p)}</span><span className="row-meta">{patientIdentifier(p)}{p.primary_condition && ` · ${p.primary_condition}`}</span></span>
                <span className="num">{p.counts.genomic} {p.counts.genomic === 1 ? "variant" : "variants"}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Evidence({ board }: { board: Board }) {
  const nameOf = usePatientLabels();
  return (
    <>
      <section className="panel">
        <div className="section-head">
          <h2 className="section-title">{nameOf(board.person_id)}</h2>
          <Link className="section-action" to={`/profiles/${board.person_id}`}>Open record</Link>
        </div>
        <p className="prose">{board.evidence_summary}</p>
        {board.actionable_genes.length > 0 && <p className="mt-2 flex flex-wrap gap-2">{board.actionable_genes.map((g) => <span key={g} className="badge">{`${g}, recorded tier I/II`}</span>)}</p>}
        {board.demographics && Object.keys(board.demographics).length > 0 && (
          <dl className="definition mt-3">{Object.entries(board.demographics).map(([k, v]) => <div key={k} className="contents"><dt>{humanize(k)}</dt><dd>{k === "sex" || k === "gender" ? sexLabel(String(v)) : String(v)}</dd></div>)}</dl>
        )}
      </section>

      <section>
        <div className="section-head"><h2 className="section-title">Recorded variants</h2>{board.truncated && <span className="section-note">Only the newest {board.variants.length} are shown.</span>}</div>
        <div className="panel panel-flush"><div className="table-wrap" tabIndex={0} role="region" aria-label="Recorded variants">
          <table className="data-table">
            <thead><tr><th scope="col">Gene</th><th scope="col">Alteration</th><th scope="col">Type</th><th scope="col">Actionability</th><th scope="col" className="right">Allele fraction</th><th scope="col">Classification</th></tr></thead>
            <tbody>
              {board.variants.length === 0 && <tr><td colSpan={6} className="table-empty">No variant is recorded for this patient</td></tr>}
              {board.variants.map((v) => (
                <tr key={v.id}>
                  <td><span className="gene">{v.gene ?? "Unknown"}</span></td>
                  <td className="mono variant-cell">{v.variant ?? v.hgvs_p ?? v.hgvs_c ?? formatLocus({ ...v, reference_allele: null, alternate_allele: null })}</td>
                  <td>{v.variant_type ?? "Not recorded"}</td>
                  <td>{v.variant_class?.includes("_") ? humanize(v.variant_class) : v.variant_class ?? "Not recorded"}</td>
                  <td className="right num">{formatFraction(v.allele_frequency)}</td>
                  <td><Call value={v.clinical_significance ?? v.clinvar_significance} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div></div>
      </section>

      <div className="halves">
        <section>
          <div className="section-head"><h2 className="section-title">Outcomes in molecularly similar patients</h2></div>
          <div className="panel panel-flush"><div className="table-wrap" tabIndex={0} role="region" aria-label="Shared genes and survival">
            <table className="data-table">
              <thead><tr><th scope="col">Shared gene</th><th scope="col" className="right">Patients</th><th scope="col">Median survival</th><th scope="col" className="right">Recorded deaths</th></tr></thead>
              <tbody>
                {board.similar_patients.length === 0 && <tr><td colSpan={4} className="table-empty">No other patient has a variant in the same genes</td></tr>}
                {board.similar_patients.map((s) => (
                  <tr key={s.gene}>
                    <td><span className="gene">{s.gene}</span></td>
                    <td className="right">{s.n_similar.toLocaleString()}</td>
                    <td>{s.median_survival_days !== null ? `${Math.round(s.median_survival_days / 30.44)} months` : "Not reached"}</td>
                    <td className="right">{(s.event_rate * 100).toFixed(0)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div></div>
        </section>
        <section>
          <div className="section-head"><h2 className="section-title">Drugs they received</h2><span className="section-note">Share of similar patients</span></div>
          <div className="panel">
            {board.drug_patterns.length === 0 ? <p className="row-meta">No drug is recorded for similar patients.</p>
              : <BarList labelWidth={210} color="var(--domain-medication)" items={board.drug_patterns.map((d) => ({ label: d.drug, percent: d.pct, value: `${d.pct}% (${d.n})` }))} />}
          </div>
        </section>
      </div>
    </>
  );
}

export default function TumorBoardPage() {
  const [params, setParams] = useSearchParams();
  const requested = Number(params.get("patient"));
  const patientId = requested > 0 ? requested : null;
  const { data: board, isError, isFetching, refetch } = useBoard(patientId);
  const pick = (id: number) => setParams({ patient: String(id) });

  return (
    <div className="stack">
      <header className="page-header">
        <div>
          <h1 className="page-title">Molecular board</h1>
          <p className="page-subtitle">One patient's variants beside what happened to others with variants in the same genes.</p>
        </div>
        {patientId !== null && <div className="page-actions"><button type="button" className="btn btn-ghost" onClick={() => setParams({})}>All patients</button></div>}
      </header>
      <div className="form-group">
        <label className="form-label" htmlFor="tumor-board-patient">Select patient (name, MRN or ID)</label>
        <PatientAutocomplete id="tumor-board-patient" placeholder="Name, MRN or ID" submitLabel="Load panel" onSelect={pick} />
      </div>
      {patientId === null ? <PatientPicks onPick={pick} />
        : isError ? <QueryErrorState message="Unable to load the evidence for this patient." onRetry={() => void refetch()} isRetrying={isFetching} />
        : !board ? <div className="skeleton skeleton-card" role="status" aria-label="Loading evidence" />
        : <Evidence board={board} />}
      <p role="note" className="row-meta">For research use. Comparisons leave out the patient shown. Survival is counted from the first recorded visit, and the median reads "Not reached" while fewer than half have a recorded death.</p>
    </div>
  );
}
