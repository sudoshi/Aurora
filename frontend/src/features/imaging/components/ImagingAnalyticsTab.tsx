import { useMemo, useState } from "react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { humanize } from "@/lib/dates";
import { useImagingStats, usePopulationAnalytics } from "../hooks/useImaging";
import { FEATURE_TYPE_NAMES, bodyPartName, modalityName, modalityOptions } from "../lib/labels";

interface Rank { name: string; value: number; extra?: string }
const FIRST_SHOWN = 12;

/** Adds up rows the records spell in different ways. */
function merge<T>(rows: T[], name: (row: T) => string, value: (row: T) => number): Rank[] {
  const totals = new Map<string, number>();
  rows.forEach((row) => totals.set(name(row), (totals.get(name(row)) ?? 0) + value(row)));
  return [...totals].map(([key, total]) => ({ name: key, value: total })).sort((a, b) => b.value - a.value);
}

function Ranked({ title, rows, first, unit, extra }: { title: string; rows: Rank[]; first: string; unit: string; extra?: string }) {
  const [all, setAll] = useState(false);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const shown = all ? rows : rows.slice(0, FIRST_SHOWN);
  return (
    <section className="panel" aria-label={title}>
      <div className="section-head"><h2 className="section-title">{title}</h2></div>
      <table className="ranked">
        <thead><tr><th scope="col">{first}</th><th scope="col"><span className="sr-only">Share</span></th><th scope="col" className="num">{unit}</th>{extra && <th scope="col" className="num">{extra}</th>}</tr></thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.name} title={`${r.name}: ${r.value.toLocaleString()} ${unit.toLowerCase()}`}><th scope="row">{r.name}</th><td><span className="ranked-track"><span className="ranked-bar" style={{ width: `${(r.value / max) * 100}%` }} /></span></td><td className="num">{r.value.toLocaleString()}</td>{extra && <td className="num">{r.extra}</td>}</tr>
          ))}
        </tbody>
      </table>
      {rows.length > shown.length && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll(true)}>Show {rows.length - shown.length} more</button>}
    </section>
  );
}

export function ImagingAnalyticsTab() {
  const [modality, setModality] = useState("");
  const stats = useImagingStats();
  const { data, isLoading, isError, isFetching, refetch } = usePopulationAnalytics(modality || undefined);

  const modalities = useMemo(() => {
    const rows = data?.by_modality ?? [];
    return merge(rows, (r) => modalityName(r.modality), (r) => r.n).map((rank) => {
      // Patients cannot be added across codes: one person may have both.
      const codes = rows.filter((r) => modalityName(r.modality) === rank.name);
      return { ...rank, extra: codes.length === 1 ? codes[0].unique_persons.toLocaleString() : `${Math.max(...codes.map((c) => c.unique_persons))} or more` };
    });
  }, [data]);
  const bodyParts = useMemo(() => merge(data?.by_body_part ?? [], (r) => bodyPartName(r.body_part_examined) || "Not recorded", (r) => r.n), [data]);
  const features = (data?.top_features ?? []).map((f) => ({ name: `${f.feature_name} (${(FEATURE_TYPE_NAMES[f.feature_type] ?? humanize(f.feature_type)).toLowerCase()})`, value: f.n }));

  return (
    <div className="stack">
      <div className="panel imaging-filter-bar">
        <div className="toolbar">
          <select className="form-input form-select" aria-label="Modality" value={modality} onChange={(e) => setModality(e.target.value)}>
            <option value="">All modalities</option>
            {modalityOptions(stats.data?.modality_counts ?? {}).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      </div>
      {isLoading && <div role="status" className="skeleton" style={{ height: 260 }} aria-label="Loading population figures" />}
      {isError && <QueryErrorState message="Unable to load the population figures." onRetry={() => refetch()} isRetrying={isFetching} />}
      {data && modalities.length === 0 && <div className="empty-state"><h2 className="empty-title">Nothing to count yet</h2><p className="empty-message">Figures appear when studies are recorded.</p></div>}
      {data && modalities.length > 0 && (
        <div className="halves">
          <div className="stack">
            <Ranked title="Studies by modality" first="Modality" unit="Studies" extra="Patients" rows={modalities} />
            {features.length > 0 ? <Ranked title="Most frequent AI features" first="Feature" unit="Times found" rows={features} /> : <section className="panel"><h2 className="section-title">Most frequent AI features</h2><p className="section-note" style={{ marginTop: 6 }}>No feature has been extracted yet.</p></section>}
          </div>
          <Ranked title="Studies by body part" first="Body part" unit="Studies" rows={bodyParts} />
        </div>
      )}
    </div>
  );
}
