import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { formatDate } from "@/lib/dates";
import type { ImagingStudy } from "../types";
import { bodyPartName, modalityName, studyTitle } from "../lib/labels";
import { StudyComparisonViewer } from "./StudyComparisonViewer";

interface StudyBrowserProps {
  studies: ImagingStudy[];
  personId: number;
  /** Actions for one study, such as flagging it. */
  renderActions?: (study: ImagingStudy) => ReactNode;
}

const MANY = 12;

/** A patient's studies, newest first, with two chosen for a side-by-side comparison. */
export function StudyBrowser({ studies, personId, renderActions }: StudyBrowserProps) {
  const [modality, setModality] = useState<string | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
  const [comparing, setComparing] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const names = [...new Set(studies.map((s) => modalityName(s.modality)))].sort();
  const matching = studies.filter((s) => !modality || modalityName(s.modality) === modality);
  const shown = showAll ? matching : matching.slice(0, MANY);
  const pair = chosen.map((id) => studies.find((s) => s.id === id)).filter((s): s is ImagingStudy => Boolean(s))
    .sort((a, b) => (a.study_date ?? "").localeCompare(b.study_date ?? ""));

  const toggle = (id: number) => {
    setComparing(false);
    // A third choice replaces the older of the two.
    setChosen((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id].slice(-2)));
  };

  return (
    <section aria-labelledby="browser-title">
      <div className="section-head">
        <h2 className="section-title" id="browser-title">All studies</h2>
        <span className="section-note">Tick two studies to compare them.</span>
        <button type="button" className="btn btn-secondary btn-sm" disabled={pair.length !== 2} onClick={() => setComparing(true)}>Compare studies</button>
      </div>
      {names.length > 1 && (
        <div className="toolbar" role="group" aria-label="Modality" style={{ marginBottom: 10 }}>
          <button type="button" className="filter-chip" aria-pressed={modality === null} onClick={() => setModality(null)}>All ({studies.length})</button>
          {names.map((name) => (
            <button key={name} type="button" className="filter-chip" aria-pressed={modality === name} onClick={() => setModality(modality === name ? null : name)}>
              {name} ({studies.filter((s) => modalityName(s.modality) === name).length})
            </button>
          ))}
        </div>
      )}
      {comparing && pair.length === 2 && <StudyComparisonViewer earlier={pair[0]} later={pair[1]} onClose={() => setComparing(false)} />}
      <div className="panel panel-flush table-wrap" tabIndex={0} role="region" aria-label="Imaging studies">
        <table className="data-table">
          <thead><tr><th scope="col">Compare</th><th scope="col">Study</th><th scope="col">Date</th><th scope="col">Modality</th><th scope="col" className="right">Images</th><th scope="col" className="right">Measurements</th>{renderActions && <th scope="col"><span className="sr-only">Actions</span></th>}</tr></thead>
          <tbody>
            {shown.map((study) => (
              <tr key={study.id} className={chosen.includes(study.id) ? "selected" : undefined}>
                <td><input type="checkbox" checked={chosen.includes(study.id)} onChange={() => toggle(study.id)} aria-label={`Compare ${studyTitle(study)}, ${formatDate(study.study_date)}`} /></td>
                <td className="study-cell"><Link className="link" to={`/imaging/studies/${study.id}`} state={{ fromPatient: personId }}>{studyTitle(study)}</Link><span className="row-meta">{bodyPartName(study.body_part)}</span></td>
                <td className="num" style={{ whiteSpace: "nowrap" }}>{formatDate(study.study_date)}</td>
                <td>{modalityName(study.modality)}</td>
                <td className="num right">{study.num_instances ?? "Not recorded"}</td>
                <td className="num right">{study.measurement_count ?? 0}</td>
                {renderActions && <td className="right">{renderActions(study)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {matching.length > shown.length && <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: 10 }} onClick={() => setShowAll(true)}>Show {matching.length - shown.length} older</button>}
    </section>
  );
}
