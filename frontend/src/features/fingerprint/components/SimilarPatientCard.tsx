import { sexLabel } from "@/config/clinical";
import { Link } from "react-router-dom";
import { ageAt } from "@/lib/dates";
import { DIMENSIONS, percent, tagLabel } from "../lib/similarity";
import type { SimilarPatientResult } from "../types";
import { DimensionBar } from "./DimensionBar";
import { OutcomeBadge } from "./OutcomeBadge";

export function SimilarPatientCard({ result }: { result: SimilarPatientResult }) {
  const { patient, outcome } = result;
  const age = ageAt(patient?.date_of_birth);
  const scores = { genomic: result.genomic_similarity, volumetric: result.volumetric_similarity, clinical: result.clinical_similarity };
  return (
    <li className="panel match">
      <div>
        <div className="match-head">
          <div>
            <Link className="roster-name" to={`/profiles/${result.patient_id}`}>{patient ? `${patient.last_name}, ${patient.first_name}` : `Patient ${result.patient_id}`}</Link>
            {patient && <span className="row-meta">{[patient.mrn, sexLabel(patient.sex), age !== null ? `${age} years` : null].filter(Boolean).join(", ")}</span>}
          </div>
          <div><span className="match-score">{percent(result.composite_score) ?? "No score"}</span><span className="row-meta">Record match</span></div>
        </div>
        {patient && patient.primary_conditions.length > 0 && <p className="section-note" style={{ marginTop: 6 }}>{patient.primary_conditions.join(", ")}</p>}
      </div>
      <div>{DIMENSIONS.map(({ key, label }) => <DimensionBar key={key} dimension={key} label={label} value={scores[key]} />)}</div>
      <div className="match-wide">
        {result.explanation && <p className="section-note" style={{ marginBottom: 8 }}>{result.explanation}</p>}
        <div className="toolbar">
          <OutcomeBadge rating={outcome?.clinician_rating ?? null} />
          {outcome?.decision_tags.slice(0, 5).map((tag) => <span key={tag} className="badge">{tagLabel(tag)}</span>)}
        </div>
        {outcome?.hindsight_note && <p className="section-note" style={{ marginTop: 8 }}><strong>In hindsight:</strong> {outcome.hindsight_note}</p>}
      </div>
    </li>
  );
}
