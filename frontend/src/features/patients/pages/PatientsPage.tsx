import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Flag, Search } from "lucide-react";
import { SpectrumStrip } from "@/components/charts/RecordSpectrum";
import { monthIndex } from "@/components/charts/spectrum";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { CATEGORY_LABELS, sexLabel } from "@/config/clinical";
import { LANE_META, RECORD_LANES, type RecordLane } from "@/config/lanes";
import { useRoster, type PatientCategory, type RosterPatient } from "@/features/workspace/api";
import { ageAt, parseClinicalDate } from "@/lib/dates";
import { patientIdentifier, patientLabel, patientName } from "@/lib/patientLabel";
import { useProfileStore } from "@/stores/profileStore";
import { AddPatientDialog } from "../components/AddPatientDialog";

type Sort = "name" | "recent" | "records" | "age";
const total = (p: RosterPatient) => Object.values(p.counts).reduce((sum, n) => sum + n, 0);
const latest = (p: RosterPatient) => Math.max(0, ...Object.values(p.activity).flatMap((months) => Object.keys(months).map(monthIndex)));

const SORTS: Record<Sort, { label: string; compare: (a: RosterPatient, b: RosterPatient) => number }> = {
  name: { label: "Name", compare: (a, b) => a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name) },
  recent: { label: "Latest activity", compare: (a, b) => latest(b) - latest(a) },
  records: { label: "Most records", compare: (a, b) => total(b) - total(a) },
  age: { label: "Oldest", compare: (a, b) => (a.date_of_birth ?? "9999").localeCompare(b.date_of_birth ?? "9999") },
};

function age(p: RosterPatient): string {
  const years = ageAt(p.date_of_birth, p.deceased_at ? parseClinicalDate(p.deceased_at) : undefined);
  return years === null ? "" : String(years);
}

export function PatientsPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const roster = useRoster();
  const { recentProfiles, clearRecentProfiles } = useProfileStore();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [sort, setSort] = useState<Sort>("name");

  const category = params.get("category") as PatientCategory | null;
  const has = params.get("has") as RecordLane | null;
  const show = params.get("show");
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };

  const all = useMemo(() => roster.data ?? [], [roster.data]);
  const end = useMemo(() => Math.max(0, ...all.map(latest)), [all]);
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return all
      .filter((p) => !category || p.category === category)
      .filter((p) => !has || (p.counts[has] ?? 0) > 0)
      .filter((p) => show !== "flagged" || p.open_flags > 0)
      .filter((p) => show !== "case" || p.case !== null)
      .filter((p) => {
        const text = `${p.first_name} ${p.last_name} ${p.mrn} ${p.primary_condition ?? ""} ${p.case?.title ?? ""}`.toLowerCase();
        return words.every((w) => text.includes(w));
      })
      .sort(SORTS[sort].compare);
  }, [all, category, has, show, query, sort]);
  const filtered = Boolean(category || has || show || query);

  return (
    <div className="stack">
      <header className="page-header">
        <div>
          <h1 className="page-title">Patients</h1>
          <p className="page-subtitle">Each strip shows the last three years of a record, one line for each record type. The first column holds everything older.</p>
        </div>
        <div className="page-actions"><button type="button" className="btn btn-primary" onClick={() => set("new", "1")}>Add patient</button></div>
      </header>

      <div className="toolbar roster-toolbar neo-surface">
        <label className="search-bar"><Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Search patients" placeholder="Name, MRN or condition" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <select className="form-input form-select" aria-label="Category" value={category ?? ""} onChange={(e) => set("category", e.target.value || null)}>
          <option value="">All categories</option>
          {Object.entries(CATEGORY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select className="form-input form-select" aria-label="Record type" value={has ?? ""} onChange={(e) => set("has", e.target.value || null)}>
          <option value="">Any record type</option>
          {RECORD_LANES.map((lane) => <option key={lane} value={lane}>Has {LANE_META[lane].label.toLowerCase()}</option>)}
        </select>
        <button type="button" className="filter-chip" aria-pressed={show === "case"} onClick={() => set("show", show === "case" ? null : "case")}>With a case</button>
        <button type="button" className="filter-chip" aria-pressed={show === "flagged"} onClick={() => set("show", show === "flagged" ? null : "flagged")}>Flagged</button>
        <select className="form-input form-select" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          {Object.entries(SORTS).map(([value, s]) => <option key={value} value={value}>{s.label}</option>)}
        </select>
        <span className="toolbar-end" role="status">{roster.data ? `${shown.length} of ${all.length}` : ""}</span>
      </div>

      {!filtered && recentProfiles.length > 0 && (
        <nav className="toolbar" aria-label="Recently viewed">
          <span className="section-note">Recent</span>
          {recentProfiles.slice(0, 6).map((r) => {
            const current = all.find(p => p.id === r.patientId);
            return (
              <Link key={r.patientId} className="filter-chip" to={`/profiles/${r.patientId}`}>
                {current ? patientLabel(current) : patientIdentifier({ id: r.patientId })}
              </Link>
            );
          })}
          <button type="button" className="btn btn-ghost btn-sm" onClick={clearRecentProfiles}>Clear recent</button>
        </nav>
      )}

      <ul className="lane-legend roster-legend neo-well" aria-label="Record types">
        {RECORD_LANES.map((lane) => <li key={lane} className={`lane-key lane-${lane}`}>{LANE_META[lane].label}</li>)}
      </ul>

      {roster.isLoading && <div role="status" className="stack" aria-label="Loading patients">{Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton" style={{ height: 44 }} />)}</div>}
      {roster.isError && <QueryErrorState message="Unable to load patients. Please try again." onRetry={() => roster.refetch()} isRetrying={roster.isFetching} />}
      {roster.data && shown.length === 0 && (
        <div className="empty-state">
          <h2 className="empty-title">{all.length === 0 ? "No patients yet" : "No patient matches"}</h2>
          <p className="empty-message">{all.length === 0 ? "Add a patient to start a record." : "Remove a filter or change the search."}</p>
          {filtered && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setQuery(""); setParams({}, { replace: true }); }}>Clear filters</button>}
        </div>
      )}
      {shown.length > 0 && (
        <div className="panel panel-flush table-wrap" tabIndex={0} role="region" aria-label="Patients">
          <table className="data-table roster">
            <thead><tr><th scope="col">Patient</th><th scope="col">Age, sex</th><th scope="col">Leading problem</th><th scope="col">Record</th><th scope="col" className="right">Entries</th><th scope="col">Case</th></tr></thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className="clickable" onClick={(e) => { if (!(e.target as HTMLElement).closest("a")) navigate(`/profiles/${p.id}`); }}>
                  <td>
                    <Link className="row-title roster-name" to={`/profiles/${p.id}`} aria-describedby={`roster-mrn-${p.id}`}>{patientName(p, "family")}</Link>
                    <span className="row-meta mono" id={`roster-mrn-${p.id}`}>{patientIdentifier(p)}</span>
                  </td>
                  <td className="num">{[age(p), sexLabel(p.sex)].filter(Boolean).join(" ")}{p.deceased_at && <span className="row-meta">Deceased</span>}</td>
                  <td className="roster-problem">{p.primary_condition ?? "None recorded"}<span className="row-meta">{CATEGORY_LABELS[p.category]}</span></td>
                  <td className="roster-strip"><span className="strip-well neo-well"><SpectrumStrip activity={p.activity} end={end} /></span></td>
                  <td className="num right">{total(p)}{p.open_flags > 0 && <span className="row-meta roster-flags"><Flag size={12} aria-hidden="true" />{p.open_flags} {p.open_flags === 1 ? "flag" : "flags"}</span>}</td>
                  <td>{p.case ? <Link className="link" to={`/cases/${p.case.id}`}><StateBadge value={p.case.urgency === "routine" ? p.case.status : p.case.urgency} /><span className="sr-only"> case: {p.case.title}</span></Link> : <span className="row-meta">None</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <AddPatientDialog open={params.get("new") === "1"} onClose={() => set("new", null)} />
    </div>
  );
}
