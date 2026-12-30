import { useId, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { apiErrorMessage } from "@/lib/api-error";
import { useAcknowledgeKbAlert } from "../hooks/useReanalysis";
import { alertGene, type KbAlertResolution, type KbChangeAlert } from "../types";
import { AlertChange } from "./AlertChange";

interface ResolveAlertDialogProps {
  alert: KbChangeAlert;
  resolution: KbAlertResolution;
  onClose: () => void;
}

export function ResolveAlertDialog({ alert, resolution, onClose }: ResolveAlertDialogProps) {
  const id = useId();
  const [note, setNote] = useState("");
  const resolve = useAcknowledgeKbAlert(alert.patient_id);
  const action = resolution === "acknowledged" ? "Acknowledge alert" : "Dismiss alert";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    resolve.mutate({ alertId: alert.id, status: resolution, resolution_note: note.trim() || undefined }, { onSuccess: onClose });
  };

  return (
    <Modal open onClose={onClose} title={action} footer={
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form={id} className="btn btn-primary" disabled={resolve.isPending}>{resolve.isPending ? "Saving" : action}</button>
      </>
    }>
      <form id={id} className="stack" onSubmit={submit}>
        <p className="call-change"><span className="gene">{alertGene(alert)}</span> <AlertChange alert={alert} /></p>
        <p className="row-meta">{resolution === "acknowledged" ? "The team has seen the change and will act on it." : "The change does not matter for this patient."}</p>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-note`}>Note (optional)</label>
          <textarea id={`${id}-note`} className="form-input form-textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {resolve.isError && <p className="form-error" role="alert">{apiErrorMessage(resolve.error, "The alert was not updated. Try again.")}</p>}
      </form>
    </Modal>
  );
}
