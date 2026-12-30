import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { formatDate } from "@/lib/dates";
import { useImagingStats, useImagingStudies } from "../hooks/useImaging";
import { usePatientLabels } from "@/features/workspace/usePatientLabels";
import type { ImagingStudy } from "../types";
import { bodyPartName, modalityName, modalityOptions, plural, studyTitle } from "../lib/labels";
import { ImagingIngestion } from "./ImagingIngestion";
import { LinkStudiesDialog } from "./LinkStudiesDialog";
import { PatientSelect } from "./PatientSelect";

const DEFAULT_MODALITIES: Record<string, number> = { CT: 0, MR: 0, PT: 0, US: 0, CR: 0, DX: 0, MG: 0 };

function StudyRow({ study, name, chosen, onToggle }: { study: ImagingStudy; name: string; chosen: boolean; onToggle: () => void }) {
  const patientId = study.person_id;
  const statusClass = study.status === "indexed" ? "imaging-status-pill is-indexed" : study.example_scan ? "imaging-status-pill is-example" : "imaging-status-pill";
  const statusText = study.status === "indexed" ? plural(study.num_images ?? 0, "image") : study.example_scan ? "Example scan" : "Not stored";
  return (
    <tr className={chosen ? "selected" : undefined}>
      <td><input type="checkbox" checked={chosen} onChange={onToggle} aria-label={`Select ${studyTitle(study)}, ${name}, study ${study.id}`} /></td>
      <td className="study-cell"><Link className="link" to={`/imaging/studies/${study.id}`}>{studyTitle(study)}</Link><span className="row-meta">{bodyPartName(study.body_part ?? study.body_part_examined)}</span></td>
      <td>{patientId ? <Link className="link" to={`/profiles/${patientId}`}>{name}</Link> : name}</td>
      <td className="num" style={{ whiteSpace: "nowrap" }}>{formatDate(study.study_date)}</td>
      <td>{modalityName(study.modality)}</td>
      <td className="num right">{study.measurement_count ?? 0}</td>
      <td className="num right">{study.segmentation_count ?? 0}</td>
      <td style={{ whiteSpace: "nowrap" }}><span className={statusClass}>{statusText}</span></td>
    </tr>
  );
}

export function ImagingStudiesTab() {
  const [params, setParams] = useSearchParams();
  const modality = params.get("modality") ?? "";
  const patient = Number(params.get("patient")) || null;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const [chosen, setChosen] = useState<number[]>([]);
  const [linking, setLinking] = useState(false);
  const nameOf = usePatientLabels("family");
  const stats = useImagingStats();
  const { data, isLoading, isError, isFetching, refetch } = useImagingStudies({ modality: modality || undefined, person_id: patient ?? undefined, page, per_page: 25 });

  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value); else next.delete(key);
    }
    setChosen([]);
    setParams(next, { replace: true });
  };
  const counts = stats.data?.modality_counts;
  const options = counts && Object.keys(counts).length > 0 ? modalityOptions(counts) : Object.keys(DEFAULT_MODALITIES).map((code) => ({ value: code, label: modalityName(code) === code ? code : `${modalityName(code)} (${code})` }));
  const rows = data?.data ?? [];

  return (
    <div className="stack">
      <section className="stack" style={{ gap: 12 }} aria-label="Studies">
        <div className="panel imaging-filter-bar">
          <div className="toolbar">
            <select className="form-input form-select" aria-label="Modality" value={modality} onChange={(e) => set({ modality: e.target.value || null, page: null })}>
              <option value="">All modalities</option>
              {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <PatientSelect label="Patient" empty="All patients" value={patient} onChange={(id) => set({ patient: id ? String(id) : null, page: null })} />
            <button type="button" className="btn btn-secondary" disabled={chosen.length === 0} onClick={() => setLinking(true)}>Link to patient{chosen.length > 0 ? ` (${chosen.length})` : ""}</button>
            <span className="toolbar-end" role="status">{data ? plural(data.total, "study", "studies") : ""}</span>
          </div>
        </div>
        {isLoading && <div role="status" className="skeleton" style={{ height: 320 }} aria-label="Loading studies" />}
        {isError && <QueryErrorState message="Unable to load the imaging studies." onRetry={() => refetch()} isRetrying={isFetching} />}
        {data && rows.length === 0 && (
          <div className="empty-state">
            <h2 className="empty-title">{modality || patient ? "No study matches" : "No studies yet"}</h2>
            <p className="empty-message">{modality || patient ? "Change the modality or the patient." : "Bring studies in with one of the imports below."}</p>
            {(modality || patient) && <button type="button" className="btn btn-secondary btn-sm" onClick={() => set({ modality: null, patient: null, page: null })}>Clear filters</button>}
          </div>
        )}
        {data && rows.length > 0 && (
          <div className="panel panel-flush">
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Imaging studies">
              <table className="data-table">
                <thead><tr><th scope="col"><span className="sr-only">Select</span></th><th scope="col">Study</th><th scope="col">Patient</th><th scope="col">Date</th><th scope="col">Modality</th><th scope="col" className="right">Measured</th><th scope="col" className="right">Segmented</th><th scope="col">Images</th></tr></thead>
                <tbody>
                  {rows.map((study) => (
                    <StudyRow key={study.id} study={study} name={nameOf(study.person_id)} chosen={chosen.includes(study.id)}
                      onToggle={() => setChosen((c) => (c.includes(study.id) ? c.filter((id) => id !== study.id) : [...c, study.id]))} />
                  ))}
                </tbody>
              </table>
            </div>
            {data.last_page > 1 && (
              <div className="pagination">
                <button type="button" className="btn btn-secondary btn-sm" aria-label="Previous page" disabled={page <= 1} onClick={() => set({ page: page > 2 ? String(page - 1) : null })}>Previous</button>
                <span>Page {data.current_page} of {data.last_page}</span>
                <button type="button" className="btn btn-secondary btn-sm" aria-label="Next page" disabled={page >= data.last_page} onClick={() => set({ page: String(page + 1) })}>Next</button>
              </div>
            )}
          </div>
        )}
      </section>
      <ImagingIngestion modality={modality || undefined} />
      {linking && <LinkStudiesDialog studyIds={chosen} studies={rows} onClose={() => setLinking(false)} onLinked={() => setChosen([])} />}
    </div>
  );
}
