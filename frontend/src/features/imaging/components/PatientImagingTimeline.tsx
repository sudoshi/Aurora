import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { ageAt } from "@/lib/dates";
import { usePatientsWithImaging } from "../hooks/useImaging";
import { usePatientLabels } from "@/features/workspace/usePatientLabels";
import { plural } from "../lib/labels";
import { PatientImagingHistory } from "./PatientImagingHistory";

const MINIMUMS = [1, 2, 3, 5, 10];

/** Chooses a patient with imaging, then shows the whole history. */
export default function PatientImagingTimeline() {
  const [params, setParams] = useSearchParams();
  const [least, setLeast] = useState(2);
  const [page, setPage] = useState(1);
  const patient = Number(params.get("patient")) || null;
  const nameOf = usePatientLabels("family");
  const list = usePatientsWithImaging({ min_studies: least, per_page: 25, page });
  const choose = (id: number | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set("patient", String(id)); else next.delete("patient");
    setParams(next);
  };

  if (patient) {
    return (
      <div className="stack">
        <div className="panel imaging-patient-bar">
          <h2 className="section-title">{nameOf(patient)}</h2>
          <div className="imaging-patient-actions">
            <Link className="link" to={`/profiles/${patient}`}>Open the record</Link>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => choose(null)}>Choose another patient</button>
          </div>
        </div>
        <PatientImagingHistory key={patient} personId={patient} />
      </div>
    );
  }
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="panel imaging-filter-bar">
        <div className="toolbar">
          <select className="form-input form-select" aria-label="Fewest studies" value={least} onChange={(e) => { setLeast(Number(e.target.value)); setPage(1); }}>
            {MINIMUMS.map((n) => <option key={n} value={n}>{n === 1 ? "Any number of studies" : `${n} or more studies`}</option>)}
          </select>
          <span className="toolbar-end" role="status">{list.data ? plural(list.data.total, "patient") : ""}</span>
        </div>
      </div>
      {list.isLoading && <div role="status" className="skeleton skeleton-card" aria-label="Loading patients" />}
      {list.isError && <QueryErrorState message="Unable to load patients with imaging." onRetry={() => list.refetch()} isRetrying={list.isFetching} />}
      {list.data?.data.length === 0 && <div className="empty-state"><h2 className="empty-title">No patient matches</h2><p className="empty-message">Lower the number of studies.</p></div>}
      {list.data && list.data.data.length > 0 && (
        <div className="panel panel-flush">
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Patients with imaging">
            <table className="data-table">
              <thead><tr><th scope="col">Patient</th><th scope="col">Age</th><th scope="col" className="right">Studies</th></tr></thead>
              <tbody>
                {list.data.data.map((p) => (
                  <tr key={p.person_id}>
                    <td><button type="button" className="link" onClick={() => choose(p.person_id)}>{nameOf(p.person_id, p)}</button></td>
                    <td className="num">{ageAt(p.date_of_birth) ?? "Not recorded"}</td>
                    <td className="num right">{p.study_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {list.data.last_page > 1 && (
            <div className="pagination">
              <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span>Page {list.data.current_page} of {list.data.last_page}</span>
              <button type="button" className="btn btn-secondary btn-sm" disabled={page >= list.data.last_page} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
