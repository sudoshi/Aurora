import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { ScrollableBody } from "@/components/ui/ScrollableBody";
import { toast } from "@/components/ui/Toast";
import { usePatientLabels } from "@/features/workspace/usePatientLabels";
import { apiErrorMessage } from "@/lib/api-error";
import { useAssessOutcome, useFingerprintPermissions } from "../hooks/useFingerprint";
import { RATINGS } from "../lib/similarity";
import type { ClinicianRating, OutcomeTrajectory } from "../types";
import { DecisionTagChips } from "./DecisionTagChips";

interface OutcomeAssessmentModalProps {
  open: boolean;
  onClose: () => void;
  patientId: number;
  /** The saved assessment, to revise. Saving replaces it. */
  current?: OutcomeTrajectory["assessment"];
}

const DEFAULT_TAGS = ["drug-switch", "dose-reduction", "surgical-candidate", "immunotherapy-ae", "palliative-transition", "complete-response"];

export function OutcomeAssessmentModal(props: OutcomeAssessmentModalProps) {
  const { canAssess } = useFingerprintPermissions();
  // Mounting on open starts each assessment from what is saved now.
  return canAssess && props.open ? <AssessmentForm key={props.patientId} {...props} /> : null;
}

function AssessmentForm({ onClose, patientId, current }: OutcomeAssessmentModalProps) {
  const nameOf = usePatientLabels();
  const assess = useAssessOutcome();
  const [rating, setRating] = useState<ClinicianRating | null>(current?.rating ?? null);
  const [tags, setTags] = useState<string[]>(current?.decision_tags ?? []);
  const [factors, setFactors] = useState(current?.factors ?? "");
  const [hindsight, setHindsight] = useState(current?.hindsight_note ?? "");

  const save = () => {
    if (!rating) return;
    assess.mutate(
      { patientId, payload: { clinician_rating: rating, clinician_factors: factors.trim() || undefined, decision_tags: tags, hindsight_note: hindsight.trim() || undefined } },
      { onSuccess: () => { toast.success("Outcome assessment saved."); onClose(); } },
    );
  };

  return (
    <Modal open onClose={onClose} title="Assess the outcome" size="lg" footer={<>
      <ScrollableBody id="assessment-patient" className="dialog-patient">
        <strong>{nameOf(patientId)}</strong>
        {current && <span className="row-meta">Saving replaces the recorded assessment.</span>}
      </ScrollableBody>
      <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn-primary" aria-describedby="assessment-patient" disabled={!rating || assess.isPending} onClick={save}>{assess.isPending ? "Saving" : "Save assessment"}</button>
    </>}>
      <div className="form-group">
        <span className="form-label" id="outcome-rating">Overall outcome</span>
        <div className="toolbar" role="group" aria-labelledby="outcome-rating">
          {RATINGS.map((r) => <button key={r.value} type="button" className="filter-chip" aria-pressed={rating === r.value} onClick={() => setRating(r.value)}>{r.label}</button>)}
        </div>
      </div>
      <div className="form-group"><span className="form-label">Decisions that mattered</span><DecisionTagChips tags={DEFAULT_TAGS} selected={tags} onChange={setTags} /></div>
      <div className="form-group"><label className="form-label" htmlFor="outcome-factors">What shaped the outcome</label><textarea id="outcome-factors" rows={3} className="form-input form-textarea" value={factors} onChange={(e) => setFactors(e.target.value)} /></div>
      <div className="form-group"><label className="form-label" htmlFor="outcome-hindsight">In hindsight (optional)</label><textarea id="outcome-hindsight" rows={2} className="form-input form-textarea" value={hindsight} onChange={(e) => setHindsight(e.target.value)} /><p className="form-helper">Shown to colleagues whose patient matches this one.</p></div>
      {assess.isError && <p role="alert" className="form-error">{apiErrorMessage(assess.error, "Unable to save the assessment. Please try again.")}</p>}
    </Modal>
  );
}
