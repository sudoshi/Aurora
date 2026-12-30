import { useState } from "react";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { toast } from "@/components/ui/Toast";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/dates";
import { useAssessPreview, useComputeResponse, usePatientResponseAssessments } from "../hooks/useImaging";
import type { ImagingResponseAssessment, ResponsePreview, TimelineStudy } from "../types";
import { CRITERIA_NAMES, RESPONSE_NAMES, formatValue, modalityName, plural, signedPercent } from "../lib/labels";
import { RecordResponseDialog } from "./RecordResponseDialog";

const RESPONSE_TONES: Record<string, BadgeVariant> = { CR: "success", PR: "success", SD: "info", PD: "critical", NE: "inactive" };
const FIRST_SHOWN = 6;

function CategoryBadge({ category }: { category: string | null | undefined }) {
  const code = category?.trim().toUpperCase() ?? "";
  if (!code) return <Badge variant="inactive">Category unavailable</Badge>;
  return <Badge variant={RESPONSE_TONES[code] ?? "default"}>{RESPONSE_NAMES[code] ?? category}</Badge>;
}

/** Only a person can confirm a response: a computed row is never shown as confirmed. */
function standing(a: ImagingResponseAssessment): string {
  if (a.source_type !== "manual") return "Computed · Unconfirmed";
  return a.is_confirmed && a.assessed_by !== null ? "Clinician confirmed" : "Unconfirmed manual";
}

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** A missing value reads as missing: zero would mean the lesion had gone. */
function Amount({ value, percent = false }: { value: number | null; percent?: boolean }) {
  if (!isNumber(value)) return <span className="row-meta">Not available</span>;
  return <>{percent ? signedPercent(value) : formatValue(value)}</>;
}

function History({ rows, studies }: { rows: ImagingResponseAssessment[]; studies: TimelineStudy[] }) {
  const [showAll, setShowAll] = useState(false);
  const dateOf = (id: number) => studies.find((s) => s.id === id)?.study_date;
  const sorted = [...rows].sort((a, b) => b.assessment_date.localeCompare(a.assessment_date));
  const shown = showAll ? sorted : sorted.slice(0, FIRST_SHOWN);
  return (
    <>
      <div className="panel panel-flush table-wrap" tabIndex={0} role="region" aria-label="Response assessments">
        <table className="data-table">
          <thead><tr><th scope="col">Assessed</th><th scope="col">Response</th><th scope="col">Criteria</th><th scope="col">Compared</th><th scope="col" className="right">Baseline</th><th scope="col" className="right">Current</th><th scope="col" className="right">Change</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {shown.map((a) => (
              <tr key={a.id}>
                <td className="num" style={{ whiteSpace: "nowrap" }}>{formatDate(a.assessment_date)}</td>
                <td style={{ minWidth: 220 }}><CategoryBadge category={a.response_category} />{a.rationale && <span className="row-meta">{a.rationale}</span>}</td>
                <td style={{ whiteSpace: "nowrap" }}>{CRITERIA_NAMES[a.criteria_type] ?? a.criteria_type}</td>
                <td className="num">{dateOf(a.baseline_study_id) && dateOf(a.current_study_id) ? <><span style={{ whiteSpace: "nowrap" }}>{formatDate(dateOf(a.current_study_id))}</span><span className="row-meta">against {formatDate(dateOf(a.baseline_study_id))}</span></> : `Study ${a.current_study_id} against ${a.baseline_study_id}`}</td>
                {[a.baseline_value, a.current_value, a.percent_change_from_baseline].some(isNumber) ? <>
                  <td className="num right"><Amount value={a.baseline_value} /></td>
                  <td className="num right"><Amount value={a.current_value} /></td>
                  <td className="num right"><Amount value={a.percent_change_from_baseline} percent /></td>
                </> : <td colSpan={3} className="right"><span className="row-meta">Values not available</span></td>}
                <td>{standing(a)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sorted.length > shown.length && <button type="button" className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setShowAll(true)}>Show {sorted.length - shown.length} older</button>}
    </>
  );
}

function Result({ result, saved }: { result: ResponsePreview | ImagingResponseAssessment; saved: boolean }) {
  return (
    <div className="notice" role="status">
      <span>
        <CategoryBadge category={result.response_category} />{" "}
        {saved ? "Saved as computed and unconfirmed." : "Preview only, nothing is saved."}{" "}
        {isNumber(result.baseline_value) && isNumber(result.current_value) && `Target sum ${formatValue(result.baseline_value)} to ${formatValue(result.current_value)} mm${isNumber(result.percent_change_from_baseline) ? ` (${signedPercent(result.percent_change_from_baseline)})` : ""}. `}
        {result.rationale}
      </span>
    </div>
  );
}

/** Computes, records and lists treatment response. */
export default function ResponseAssessmentPanel({ personId, studies }: { personId: number; studies: TimelineStudy[] }) {
  const history = usePatientResponseAssessments(personId);
  const compute = useComputeResponse();
  const preview = useAssessPreview();
  const [current, setCurrent] = useState(0);
  const [baseline, setBaseline] = useState(0);
  const [criteria, setCriteria] = useState("auto");
  const [recording, setRecording] = useState(false);

  const measured = studies.filter((s) => s.measurement_count > 0);
  const request = { personId, current_study_id: current, criteria_type: criteria };
  const failed = compute.isError ? compute.error : preview.isError ? preview.error : null;
  const option = (s: TimelineStudy) => <option key={s.id} value={s.id}>{formatDate(s.study_date)}, {modalityName(s.modality)}, {plural(s.measurement_count, "measurement")}</option>;

  return (
    <section className="stack" style={{ gap: 12 }} aria-labelledby="response-title">
      <div className="section-head" style={{ marginBottom: 0 }}>
        <h2 className="section-title" id="response-title">Treatment response</h2>
        <button type="button" className="btn btn-secondary btn-sm" disabled={studies.length < 2} onClick={() => setRecording(true)}>Record an assessment</button>
      </div>

      <div className="panel">
        <p className="section-note" style={{ marginBottom: 12, maxWidth: "90ch" }}>
          Limited research-only comparison of RECIST 1.1 target lesion sums: response from baseline, progression from the smallest earlier sum. Non-target lesions and new lesions are not evaluated. A computed result stays unconfirmed until a clinician reviews it.
        </p>
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label" htmlFor="response-current">Current study</label>
            <select id="response-current" className="form-input form-select" value={current} onChange={(e) => { setCurrent(Number(e.target.value)); compute.reset(); preview.reset(); }}>
              <option value={0}>{measured.length ? "Choose a study" : "No study has measurements"}</option>
              {measured.map(option)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="response-baseline">Baseline</label>
            <select id="response-baseline" className="form-input form-select" value={baseline} onChange={(e) => setBaseline(Number(e.target.value))}>
              <option value={0}>First study with target lesions</option>
              {measured.filter((s) => s.id !== current).map(option)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="response-criteria">Criteria</label>
            <select id="response-criteria" className="form-input form-select" value={criteria} onChange={(e) => setCriteria(e.target.value)}>
              <option value="auto">Automatic (RECIST 1.1)</option>
              <option value="recist">RECIST 1.1</option>
            </select>
          </div>
        </div>
        <div className="toolbar">
          <button type="button" className="btn btn-primary" disabled={!current || compute.isPending} onClick={() => { preview.reset(); compute.mutate({ ...request, baseline_study_id: baseline || undefined }, { onSuccess: () => toast.success("Response assessment saved.") }); }}>{compute.isPending ? "Computing" : "Compute and save"}</button>
          <button type="button" className="btn btn-secondary" disabled={!current || baseline !== 0 || preview.isPending} title={baseline !== 0 ? "A preview always starts from the first study with target lesions." : undefined} onClick={() => { compute.reset(); preview.mutate(request); }}>{preview.isPending ? "Working" : "Preview"}</button>
          {baseline !== 0 && <span className="section-note">Preview always starts from the first study with target lesions.</span>}
        </div>
        {(compute.data ?? preview.data) && <div style={{ marginTop: 12 }}><Result result={(compute.data ?? preview.data)!} saved={Boolean(compute.data)} /></div>}
        {failed && <p role="alert" className="notice notice-critical" style={{ marginTop: 12 }}>{apiErrorMessage(failed, "Unable to compute a response for this study. Please try again.")}</p>}
      </div>

      {history.isLoading && <div role="status" className="skeleton skeleton-card" aria-label="Loading response assessments" />}
      {history.isError && <QueryErrorState compact message="Unable to load response assessment history." onRetry={() => history.refetch()} isRetrying={history.isFetching} />}
      {history.data?.length === 0 && <p className="section-note">No response is assessed yet. It takes two dated studies.</p>}
      {history.data && history.data.length > 0 && <History rows={history.data} studies={studies} />}
      {recording && <RecordResponseDialog personId={personId} studies={studies} onClose={() => setRecording(false)} />}
    </section>
  );
}
