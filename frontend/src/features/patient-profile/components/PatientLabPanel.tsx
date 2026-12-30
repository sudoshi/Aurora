import { Fragment, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { formatDate } from "@/lib/dates";
import type { ClinicalEvent } from "../types/profile";
import { downloadEventsAsCsv } from "../utils/csvExport";
import { eventValue, formatNumber } from "../utils/events";
import { buildLabSeries, isOutside, rangeText, type LabSeries } from "../utils/labs";
import { InlineActionMenu } from "./InlineActionMenu";
import { LabChart, LabSpark } from "./record/LabChart";
import { FlagDialog } from "./record/RecordDialogs";
import { useRecordPanel } from "./record/RecordPanelContext";
import { SelectActToolbar } from "./SelectActToolbar";

type Filter = "all" | "latest" | "ever";

function change({ values }: LabSeries): string {
  if (values.length < 2) return "";
  const delta = values[values.length - 1].value - values[values.length - 2].value;
  return delta === 0 ? "No change" : `${delta > 0 ? "+" : "\u2212"}${formatNumber(Math.abs(delta))}`;
}

function Detail({ series, patientId }: { series: LabSeries; patientId: number }) {
  return (
    <div className="lab-detail">
      <LabChart series={series} />
      <table className="data-table">
        <thead><tr><th scope="col">Date</th><th scope="col">Result</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>
          {[...series.values].reverse().map((v) => (
            <tr key={v.id}>
              <td className="nowrap">{formatDate(v.date)}</td>
              <td><span className="value-cell"><span className="num">{formatNumber(v.value)} {series.unit}</span>{isOutside(v.position) && <span className="badge badge-warning">{v.position === "low" ? "Low" : "High"}</span>}</span></td>
              <td className="right"><InlineActionMenu recordRef={`measurement:${v.id}`} domain="measurement" patientId={patientId} label={`${series.name}, ${formatDate(v.date)}`} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Results grouped by test, each with its trend against the reference range. */
export function PatientLabPanel({ events, patientId }: { events: ClinicalEvent[]; patientId: number }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [flagging, setFlagging] = useState(false);
  const panel = useRecordPanel();

  const series = useMemo(() => buildLabSeries(events), [events]);
  const text = useMemo(() => events.filter((e) => e.domain === "measurement" && e.value_numeric == null), [events]);
  const latest = series.filter((s) => isOutside(s.latest.position)).length;
  const ever = series.filter((s) => s.everOutside).length;
  const matches = (name: string) => name.toLowerCase().includes(query.trim().toLowerCase());
  const textRows = filter === "all" ? text.filter((e) => matches(e.concept_name)) : [];
  const rows = series.filter((s) => matches(s.name)
    && (filter === "all" || (filter === "latest" ? isOutside(s.latest.position) : s.everOutside)));
  const chosen = series.filter((s) => selected.has(s.key));
  const refs = chosen.map((s) => `measurement:${s.latest.id}`);

  const toggle = (key: string) => setSelected((prev) => {
    const next = new Set(prev);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  const exportRows = () => {
    const ids = new Set(chosen.flatMap((s) => s.values.map((v) => v.id)));
    downloadEventsAsCsv(events.filter((e) => e.domain === "measurement" && ids.has(e.id)), `patient-${patientId}-selected-labs.csv`);
  };

  if (series.length === 0 && text.length === 0) return <p className="empty-state">No laboratory results or vital signs are recorded.</p>;

  return (
    <div className="stack">
      <div className="toolbar">
        <label className="search-bar"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Search tests" placeholder="Search tests" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <div className="segmented" role="group" aria-label="Which tests">
          <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All {series.length}</button>
          <button type="button" aria-pressed={filter === "latest"} onClick={() => setFilter("latest")}>Latest out of range {latest}</button>
          <button type="button" aria-pressed={filter === "ever"} onClick={() => setFilter("ever")}>Ever out of range {ever}</button>
        </div>
      </div>
      <SelectActToolbar selectedCount={chosen.length} noun="test" onClear={() => setSelected(new Set())} onFlag={() => setFlagging(true)} onExport={exportRows} onDiscuss={panel ? () => panel.openPanel("discuss", refs) : undefined} />

      {rows.length === 0 ? textRows.length === 0 && <p className="empty-state">No test matches.</p> : (
        <div className="panel panel-flush"><div className="table-wrap" tabIndex={0} role="region" aria-label="Results by test">
          <table className="data-table lab-table">
            <thead><tr><th scope="col"><span className="sr-only">Select</span></th><th scope="col">Test</th><th scope="col">Latest</th><th scope="col">Change</th><th scope="col">Reference range</th><th scope="col">Trend</th><th scope="col">Date</th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <Fragment key={s.key}>
                  <tr className={selected.has(s.key) ? "selected" : undefined}>
                    <td><input type="checkbox" checked={selected.has(s.key)} onChange={() => toggle(s.key)} aria-label={`Select ${s.name}`} /></td>
                    <td className="strong"><button type="button" className="disclosure" aria-expanded={open === s.key} onClick={() => setOpen(open === s.key ? null : s.key)}>
                      {open === s.key ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}{s.name}</button></td>
                    <td><span className="value-cell"><strong className="num">{formatNumber(s.latest.value)} {s.unit}</strong>{isOutside(s.latest.position) && <span className="badge badge-warning">{s.latest.position === "low" ? "Low" : "High"}</span>}</span></td>
                    <td className="num nowrap">{change(s)}</td>
                    <td className="nowrap">{rangeText(s.low, s.high, s.unit)}</td>
                    <td>{s.values.length > 1 ? <LabSpark series={s} /> : <span className="row-meta">1 result</span>}</td>
                    <td className="nowrap">{formatDate(s.latest.date)}</td>
                  </tr>
                  {open === s.key && <tr><td colSpan={7}><Detail series={s} patientId={patientId} /></td></tr>}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div></div>
      )}

      {textRows.length > 0 && (
        <section className="panel panel-flush"><div className="section-head"><h2 className="section-title">Results without a number</h2></div>
          <ul className="rows">{textRows.map((e) => (
            <li key={e.id} className="row"><span className="row-main"><span className="row-title">{e.concept_name}</span><span className="row-meta">{eventValue(e) ?? "No result recorded"}</span></span><span className="due">{formatDate(e.start_date)}</span>
              <InlineActionMenu recordRef={`measurement:${e.id}`} domain="measurement" patientId={patientId} label={e.concept_name} /></li>
          ))}</ul></section>
      )}
      {flagging && <FlagDialog patientId={patientId} domain="measurement" refs={refs} subject={chosen.map((s) => s.name).join(", ")} onClose={() => setFlagging(false)} />}
    </div>
  );
}
