import { useState } from "react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { formatDate, humanize } from "@/lib/dates";
import { useFingerprintPermissions, usePatientOutcome } from "../hooks/useFingerprint";
import { percent, tagLabel } from "../lib/similarity";
import { OutcomeAssessmentModal } from "./OutcomeAssessmentModal";
import { OutcomeBadge } from "./OutcomeBadge";

/** This patient's own outcome, which colleagues see when the record matches theirs. */
export function PatientOutcomePanel({ patientId }: { patientId: number }) {
  const { canAssess } = useFingerprintPermissions();
  const { data: result, isLoading, isError, isFetching, refetch } = usePatientOutcome(patientId);
  const data = isError ? undefined : result;
  const [open, setOpen] = useState(false);
  const assessment = data?.assessment;
  const computed = data?.computed;
  const subScores = Object.entries(computed?.sub_scores ?? {}).filter(([, value]) => percent(value));

  return (
    <section className="panel" aria-labelledby="outcome-title">
      <div className="section-head">
        <h2 className="section-title" id="outcome-title">Outcome of this patient</h2>
        {canAssess && data && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>{assessment ? "Revise" : "Assess outcome"}</button>}
      </div>
      {isLoading && <div role="status" className="skeleton skeleton-text" aria-label="Loading outcome" />}
      {isError && <QueryErrorState compact message="Unable to load the outcome." onRetry={() => refetch()} isRetrying={isFetching} />}
      {data && !assessment && <p className="section-note">Not assessed yet.{canAssess ? "" : " Your account cannot assess outcomes."}</p>}
      {assessment && (
        <div className="stack" style={{ gap: 9 }}>
          <div className="toolbar"><OutcomeBadge rating={assessment.rating} />{assessment.decision_tags.map((tag) => <span key={tag} className="badge">{tagLabel(tag)}</span>)}</div>
          {assessment.factors && <p>{assessment.factors}</p>}
          {assessment.hindsight_note && <p><strong>In hindsight:</strong> {assessment.hindsight_note}</p>}
          <p className="section-note">{assessment.assessed_by ? `Assessed by ${assessment.assessed_by}` : "Assessor not recorded"}{assessment.assessed_at ? `, ${formatDate(assessment.assessed_at.slice(0, 10))}` : ""}</p>
        </div>
      )}
      {(percent(computed?.composite_score) || subScores.length > 0) && (
        <dl className="definition" style={{ marginTop: 10 }}>
          {percent(computed?.composite_score) && <><dt>Computed score</dt><dd className="num">{percent(computed?.composite_score)}</dd></>}
          {subScores.map(([name, value]) => [<dt key={`${name}t`}>{humanize(name)}</dt>, <dd key={name} className="num">{percent(value)}</dd>])}
        </dl>
      )}
      {open && data && <OutcomeAssessmentModal open patientId={patientId} current={assessment} onClose={() => setOpen(false)} />}
    </section>
  );
}
