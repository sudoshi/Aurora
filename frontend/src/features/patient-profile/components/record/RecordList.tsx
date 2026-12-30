import { useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import { LANE_META } from "@/config/lanes";
import { ALL_EVENT_DOMAINS, type DomainPageStatus } from "../../hooks/usePatientEventPages";
import type { ClinicalDomain, ClinicalEvent, DomainTab } from "../../types/profile";
import { eventDates, eventValue, rangePosition, refDomain } from "../../utils/events";
import { InlineActionMenu } from "../InlineActionMenu";

const PAGE = 100;

export function RangeNote({ event }: { event: ClinicalEvent }) {
  if (event.domain !== "measurement" || event.value_numeric == null) return null;
  const position = rangePosition(Number(event.value_numeric), event.reference_range_low, event.reference_range_high);
  if (position !== "low" && position !== "high") return null;
  return <span className="badge badge-warning">{position === "low" ? "Low" : "High"}</span>;
}

interface RecordListProps {
  patientId: number;
  events: ClinicalEvent[];
  domain: DomainTab;
  onDomain: (domain: DomainTab) => void;
  domainStatus: Record<ClinicalDomain, DomainPageStatus>;
  onExport: () => void;
  isExporting: boolean;
}

export function RecordList({ patientId, events, domain, onDomain, domainStatus, onExport, isExporting }: RecordListProps) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((e) => (domain === "all" || e.domain === domain)
      && (!q || `${e.concept_name} ${e.concept_code ?? ""} ${e.value_as_string ?? ""}`.toLowerCase().includes(q)));
  }, [events, domain, query]);

  const count = (d: ClinicalDomain) => {
    const s = domainStatus[d];
    return s.isPartial ? `${s.loaded.toLocaleString()}/${s.total.toLocaleString()}` : s.total.toLocaleString();
  };

  return (
    <div className="stack">
      <div className="toolbar">
        <label className="search-bar">
          <Search size={15} aria-hidden="true" />
          <input type="search" aria-label="Search records" placeholder="Search by name, code or result" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} />
        </label>
        <div className="toolbar" role="group" aria-label="Record type">
          <button type="button" className="filter-chip" aria-pressed={domain === "all"} onClick={() => onDomain("all")}>All</button>
          {ALL_EVENT_DOMAINS.filter((d) => domainStatus[d].total > 0 || d === domain).map((d) => (
            <button key={d} type="button" className="filter-chip" aria-pressed={domain === d} onClick={() => { onDomain(d); setLimit(PAGE); }}>
              {LANE_META[d].label} <span className="num">({count(d)})</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-secondary toolbar-end" onClick={onExport} disabled={isExporting} aria-busy={isExporting}>
          <Download size={15} aria-hidden="true" />{isExporting ? "Exporting" : "Export CSV"}
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="empty-state">{query ? "No record matches this search." : "No records of this type."}</p>
      ) : (
        <div className="panel panel-flush">
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Clinical records">
            <table className="data-table record-table">
              <thead><tr><th scope="col">Date</th><th scope="col">Type</th><th scope="col">Record</th><th scope="col">Result or dose</th><th scope="col">Code</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {rows.slice(0, limit).map((e) => (
                  <tr key={`${e.domain}:${e.id}`}>
                    <td className="nowrap">{eventDates(e)}</td>
                    <td className="nowrap"><span className={`lane-key lane-${e.domain}`}>{LANE_META[e.domain].label}</span></td>
                    <td className={e.domain === "visit" ? "strong first-cap" : "strong"}>{e.concept_name}</td>
                    <td><span className="value-cell">{eventValue(e)}<RangeNote event={e} /></span></td>
                    <td className="mono">{e.concept_code}</td>
                    <td className="right">{e.domain !== "visit" && <InlineActionMenu recordRef={`${e.domain}:${e.id}`} domain={refDomain(e.domain)} patientId={patientId} label={e.concept_name} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > limit && (
            <div className="pagination"><span>{limit.toLocaleString()} of {rows.length.toLocaleString()} shown</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLimit((n) => n + PAGE)}>Show {Math.min(PAGE, rows.length - limit)} more</button></div>
          )}
        </div>
      )}
    </div>
  );
}
