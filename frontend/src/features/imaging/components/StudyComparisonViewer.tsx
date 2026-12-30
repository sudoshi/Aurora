import { useState } from "react";
import { usePatientLabels } from "@/features/workspace/usePatientLabels";
import { formatDate, parseClinicalDate } from "@/lib/dates";
import type { ImagingStudy } from "../types";
import { bodyPartName, modalityName, plural, studyTitle } from "../lib/labels";
import { StudyValues } from "./StudyValues";
import { StudyImages } from "./StudyImages";

interface StudyComparisonViewerProps { earlier: ImagingStudy; later: ImagingStudy; onClose: () => void }

function interval(from: string | null, to: string | null): string | null {
  if (!from || !to) return null;
  return plural(Math.round((parseClinicalDate(to).getTime() - parseClinicalDate(from).getTime()) / 86_400_000), "day");
}

/** Two studies side by side: images when they are stored, and their measurements either way. */
export function StudyComparisonViewer({ earlier, later, onClose }: StudyComparisonViewerProps) {
  const nameOf = usePatientLabels("family");
  const [stacked, setStacked] = useState(false);
  const [swapped, setSwapped] = useState(false);
  const pair = swapped ? [later, earlier] : [earlier, later];
  const apart = interval(earlier.study_date, later.study_date);

  return (
    <div className="panel" role="region" aria-label="Study comparison" style={{ marginBottom: 14 }}>
      <div className="section-head">
        <h3 className="section-title">Comparison</h3>
        {apart && <span className="section-note">{apart} apart</span>}
        <span className="section-action toolbar">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSwapped((v) => !v)}>Swap sides</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStacked((v) => !v)}>{stacked ? "Side by side" : "Stack"}</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Close comparison</button>
        </span>
      </div>
      <div className={stacked ? "stack" : "halves"}>
        {pair.map((study) => (
          <div key={study.id} className="comparison-card">
            <div className="comparison-head">
              <strong className="row-title">{study.id === earlier.id ? "Earlier" : "Later"}: {studyTitle(study)}</strong>
              <span className="row-meta">{[formatDate(study.study_date), modalityName(study.modality), bodyPartName(study.body_part)].filter(Boolean).join(", ")}</span>
            </div>
            <StudyImages study={study} patientLabel={nameOf(study.person_id)} />
            <div className="comparison-values">
              <StudyValues studyId={study.id} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
