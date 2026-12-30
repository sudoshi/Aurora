import { useCallback, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { useRoster } from "@/features/workspace/api";
import { useDebounce } from "@/hooks/useDebounce";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/dates";
import { patientIdentifier, patientName } from "@/lib/patientLabel";
import { ArchivedCases } from "../components/ArchivedCases";
import { CaseForm } from "../components/CaseForm";
import { TemplateBrowser } from "../components/TemplateBrowser";
import { useCases, useCreateCase } from "../hooks/useCases";
import { labelOf, OPEN_STATUSES, SPECIALTIES, URGENCIES } from "../options";
import type { CaseSpecialty, CaseStatus, CaseUrgency, ClinicalCase, CreateCaseData } from "../types/case";

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

function activity(c: ClinicalCase): string {
  return [
    [c.decisions_count, "decision"], [c.discussions_count, "comment"], [c.documents_count, "document"], [c.annotations_count, "annotation"],
  ].flatMap(([n, word]) => (n ? [plural(Number(n), String(word))] : [])).join(", ") || "None yet";
}

function CaseTable({ cases }: { cases: ClinicalCase[] }) {
  const navigate = useNavigate();
  return (
    <div className="panel panel-flush table-wrap" tabIndex={0} role="region" aria-label="Cases">
      <table className="data-table case-table">
        <thead><tr><th scope="col">Case</th><th scope="col">Patient</th><th scope="col">Specialty</th><th scope="col">Status</th><th scope="col">Activity</th><th scope="col">Updated</th></tr></thead>
        <tbody>
          {cases.map((c) => (
            <tr key={c.id} data-urgency={c.urgency} className="clickable" onClick={(e) => { if (!(e.target as HTMLElement).closest("a")) navigate(`/cases/${c.id}`); }}>
              <td className="case-subject">
                <Link className="row-title" to={`/cases/${c.id}`}>{c.title}</Link>
                {c.clinical_question && <span className="row-meta clamp-2">{c.clinical_question}</span>}
              </td>
              <td>{c.patient && c.patient.id === c.patient_id ? (
                <div>
                  <Link className="link" to={`/profiles/${c.patient.id}`} aria-describedby={`case-mrn-${c.id}`}>{patientName(c.patient)}</Link>
                  <span className="row-meta mono" id={`case-mrn-${c.id}`}>{patientIdentifier(c.patient)}</span>
                </div>
              ) : <span className="row-meta">{c.patient_id ? "Details unavailable" : "Not linked"}</span>}</td>
              <td>{labelOf(SPECIALTIES, c.specialty)}</td>
              <td><span className="meta-line"><StateBadge value={c.status} />{c.urgency !== "routine" && <StateBadge value={c.urgency} />}</span></td>
              <td>{activity(c)}</td>
              <td className="num">{formatDate(c.updated_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CaseListPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const create = useCreateCase();
  const search = params.get("q") ?? "";
  const [text, setText] = useState(search);
  const change = useCallback((updates: Record<string, string | null>) => setParams((current) => {
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(updates)) { if (value) next.set(key, value); else next.delete(key); }
    return next;
  }, { replace: true }), [setParams]);

  // The address changes at once and only the request waits. A delayed address change
  // would cancel a click on a result made in the meantime.
  const onSearch = (value: string) => { setText(value); change({ q: value.trim() || null, page: null }); };
  const query = useDebounce(search);

  const status = params.get("status") as CaseStatus | null;
  const specialty = params.get("specialty") as CaseSpecialty | null;
  const urgency = params.get("urgency") as CaseUrgency | null;
  const cases = useCases({
    ...(status && { status }), ...(specialty && { specialty }), ...(urgency && { urgency }), ...(query && { search: query }),
    page: Number(params.get("page")) || 1, per_page: 25,
  });
  const presetId = Number(params.get("patient")) || 0;
  const roster = useRoster();
  const presetPatient = presetId ? roster.data?.find((p) => p.id === presetId) ?? { id: presetId } : null;
  const filtered = Boolean(status || specialty || urgency || search);
  // During debounce, only keep title matches from the current filter set.
  // Don't suggest this local subset is the full result count.
  const searching = search !== query || cases.isPlaceholderData;
  const page = searching ? undefined : cases.data;
  const matches = search && search !== query && !cases.isPlaceholderData && !cases.isError
    ? cases.data?.data.filter((row) => row.title.toLowerCase().includes(search.toLowerCase()))
    : undefined;
  const { reset } = create;
  const closeForm = useCallback(() => { reset(); change({ new: null, template: null, patient: null }); }, [reset, change]);
  const closeTemplates = useCallback(() => change({ templates: null }), [change]);
  const clear = () => { setText(""); setParams({}, { replace: true }); };

  const select = (key: string, label: string, all: string, value: string | null, options: { value: string; label: string }[]) => (
    <select className="form-input form-select" aria-label={label} value={value ?? ""} onChange={(e) => change({ [key]: e.target.value || null, page: null })}>
      <option value="">{all}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Cases</h1>
          <p className="page-subtitle">Each case puts one clinical question, one patient record and one team in the same place. You see the cases you opened or were added to.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={() => change({ templates: "1" })}>Board templates</button>
          <button type="button" className="btn btn-primary" onClick={() => change({ new: "1" })}>New case</button>
        </div>
      </header>
      <div className="toolbar neo-surface case-filters">
        <label className="search-bar"><Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Search cases" placeholder="Case title" value={text} onChange={(e) => onSearch(e.target.value)} />
        </label>
        {select("status", "Status", "Any open or closed status", status, [...OPEN_STATUSES, { value: "archived", label: "Archived" }])}
        {select("specialty", "Specialty", "All specialties", specialty, SPECIALTIES)}
        {select("urgency", "Urgency", "Any urgency", urgency, URGENCIES)}
        <span className="toolbar-end" role="status">{searching ? "Searching cases…" : page ? plural(page.total, "case") : ""}</span>
      </div>
      {(cases.isLoading || (searching && !matches?.length)) && <div role="status" className="stack" aria-label="Loading cases">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton" style={{ height: 48 }} />)}</div>}
      {!!matches?.length && (status === "archived" ? <ArchivedCases cases={matches} /> : <CaseTable cases={matches} />)}
      {!searching && cases.isError && <QueryErrorState message="Unable to load cases. Please try again." onRetry={() => cases.refetch()} isRetrying={cases.isFetching} />}
      {page?.data.length === 0 && (
        <div className="empty-state">
          <h2 className="empty-title">{filtered ? "No case matches" : "No cases yet"}</h2>
          <p className="empty-message">{filtered ? "Remove a filter or change the search." : "Open a case to put a question to a team."}</p>
          {filtered ? <button type="button" className="btn btn-secondary btn-sm" onClick={clear}>Clear filters</button>
            : <button type="button" className="btn btn-secondary btn-sm" onClick={() => change({ new: "1" })}>New case</button>}
        </div>
      )}
      {page && page.data.length > 0 && (status === "archived" ? <ArchivedCases cases={page.data} /> : <CaseTable cases={page.data} />)}
      {page && page.last_page > 1 && (
        <nav className="pagination" aria-label="Pages">
          <button type="button" className="btn btn-secondary btn-sm" disabled={page.current_page <= 1} onClick={() => change({ page: String(page.current_page - 1) })}>Previous</button>
          <span>Page {page.current_page} of {page.last_page}</span>
          <button type="button" className="btn btn-secondary btn-sm" disabled={page.current_page >= page.last_page} onClick={() => change({ page: String(page.current_page + 1) })}>Next</button>
        </nav>
      )}
      {params.get("templates") && <TemplateBrowser onClose={closeTemplates} onUse={(slug) => change({ templates: null, new: "1", template: slug })} />}
      {params.get("new") && (
        <CaseForm key={presetId} templateSlug={params.get("template")} presetPatient={presetPatient} isPending={create.isPending} onClose={closeForm}
          error={create.isError ? apiErrorMessage(create.error, "Unable to create the case. Please try again.") : null}
          onSubmit={(data) => create.mutate(data as CreateCaseData, { onSuccess: (created) => navigate(`/cases/${created.id}`) })} />
      )}
    </div>
  );
}
