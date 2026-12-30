import { useId, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { apiErrorMessage } from "@/lib/api-error";
import { useConfirmClassification } from "../hooks/useClassification";
import { CLASSIFICATION_LABEL, type AcmgClassification, type VariantClassification } from "../types";

const OPTIONS: AcmgClassification[] = ["pathogenic", "likely_pathogenic", "vus", "likely_benign", "benign"];

/** Mount it when it opens, so it starts from the call as it stands then. */
export function ConfirmClassificationDialog({ classification, onClose }: { classification: VariantClassification; onClose: () => void }) {
  const id = useId();
  const confirm = useConfirmClassification(classification.id);
  const [final, setFinal] = useState<AcmgClassification>(classification.computed_classification);
  const [reason, setReason] = useState("");
  const differs = final !== classification.computed_classification;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (differs && !reason.trim()) return;
    confirm.mutate(
      { final_classification: final, override_reason: differs ? reason.trim() : undefined },
      { onSuccess: onClose },
    );
  };

  return (
    <Modal open onClose={onClose} title="Sign off classification" footer={
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form={id} className="btn btn-primary" disabled={confirm.isPending || (differs && !reason.trim())}>{confirm.isPending ? "Saving" : "Sign off"}</button>
      </>
    }>
      <form id={id} onSubmit={submit}>
        <p className="form-group">
          The criteria give {CLASSIFICATION_LABEL[classification.computed_classification]} ({classification.computed_points} points).
          Your name and the time are recorded, and the classification cannot be changed afterwards.
        </p>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-final`}>Final classification</label>
          <select id={`${id}-final`} className="form-input form-select" value={final} onChange={(e) => setFinal(e.target.value as AcmgClassification)}>
            {OPTIONS.map((o) => <option key={o} value={o}>{CLASSIFICATION_LABEL[o]}</option>)}
          </select>
        </div>
        {differs && (
          <div className="form-group">
            <label className="form-label" htmlFor={`${id}-reason`}>Reason for a different call (required)</label>
            <textarea id={`${id}-reason`} className="form-input form-textarea" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        )}
        {confirm.isError && <p className="form-error" role="alert">{apiErrorMessage(confirm.error, "The sign-off was not saved. Try again.")}</p>}
      </form>
    </Modal>
  );
}
