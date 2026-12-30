import { sexLabel } from "@/config/clinical";
import { Link } from "react-router-dom";
import { ageAt } from "@/lib/dates";
import { patientIdentifier, patientName } from "@/lib/patientLabel";
import { DIMENSIONS, percent, tagLabel } from "../lib/similarity";
import type { SimilarPatientResult } from "../types";
import { DimensionBar } from "./DimensionBar";
import { OutcomeBadge } from "./OutcomeBadge";

export function SimilarPatientCard({ result }: { result: SimilarPatientResult }) {
  const { patient, outcome } = result;
  const age = ageAt(patient?.date_of_birth);
  const scores = { genomic: result.genomic_similarity, volumetric: result.volumetric_similarity, clinical: result.clinical_similarity };
  const compared = DIMENSIONS.filter(({ key }) => percent(scores[key]) !== null).length;
  return (
    <li className="panel match similar-match">
      <div>
        <div className="match-head">
          <div>
            <Link className="roster-name" to={`/profiles/${result.patient_id}`} aria-describedby={patient ? `match-${patient.id}` : undefined}>
              {patient ? patientName(patient, "family") : patientIdentifier({ id: result.patient_id })}
            </Link>
            {patient && <span id={`match-${patient.id}`} className="row-meta">{[patientIdentifier(patient), sexLabel(patient.sex), age !== null ? `${age} years` : null].filter(Boolean).join(", ")}</span>}
          </div>
          <div className="neo-well match-well"><span className="match-score">{percent(result.composite_score) ?? "No score"}</span><span className="row-meta">Record match</span></div>
        </div>
        {patient && patient.primary_conditions.length > 0 && <p className="section-note" style={{ marginTop: 6 }}>{patient.primary_conditions.join(", ")}</p>}
      </div>
      <div className="match-dimensions">{DIMENSIONS.map(({ key, label }) => <DimensionBar key={key} dimension={key} label={label} value={scores[key]} />)}
        {compared < DIMENSIONS.length && <p className="row-meta">{compared} of {DIMENSIONS.length} dimensions have a score.</p>}
      </div>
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
