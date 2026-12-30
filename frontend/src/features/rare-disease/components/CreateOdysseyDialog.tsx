import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { PatientAutocomplete } from "@/components/ui/PatientAutocomplete";
import { apiErrorMessage } from "@/lib/api-error";
import { patientLabel } from "@/lib/patientLabel";
import { useCreateOdyssey } from "../hooks/useRareDisease";
import type { OdysseyPatient } from "../types";

interface CreateOdysseyDialogProps {
  open: boolean;
  onClose: () => void;
  /** Presets the patient, who then cannot be changed. */
  patient?: OdysseyPatient;
}

export function CreateOdysseyDialog({ open, ...props }: CreateOdysseyDialogProps) {
  // Mounting on open starts every new odyssey from an empty form.
  return open ? <CreateOdysseyForm {...props} /> : null;
}

function CreateOdysseyForm({ onClose, patient: preset }: Omit<CreateOdysseyDialogProps, "open">) {
  const id = useId();
  const navigate = useNavigate();
  const create = useCreateOdyssey();
  const [chosen, setChosen] = useState<OdysseyPatient | null>(null);
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const patient = preset ?? chosen;
  const ready = patient !== null && title.trim() !== "";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!patient || !ready) return;
    create.mutate(
      { patient_id: patient.id, title: title.trim(), referral_reason: reason.trim() || undefined },
      { onSuccess: (odyssey) => { onClose(); navigate(`/odysseys/${odyssey.id}`); } },
    );
  };

  return (
    <Modal open onClose={onClose} title="New diagnostic odyssey" footer={
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form={id} className="btn btn-primary" aria-describedby={patient ? `${id}-chosen` : undefined} disabled={!ready || create.isPending}>{create.isPending ? "Creating" : "Create odyssey"}</button>
      </>
    }>
      <form id={id} onSubmit={submit}>
        <div className="form-group">
          <span className="form-label">Patient</span>
          {patient ? (
            <p>
              <strong id={`${id}-chosen`}>{patientLabel(patient)}</strong>
              {!preset && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChosen(null)}>Change</button>}
            </p>
          ) : (
            <PatientAutocomplete id={`${id}-patient`} ariaLabel="Patient" placeholder="Name or MRN" hideSubmitButton allowNumericId={false}
              onSelect={(patientId, p) => setChosen({ id: patientId, first_name: p?.first_name ?? null, last_name: p?.last_name ?? null, mrn: p?.mrn ?? null })} />
          )}
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-title`}>Title</label>
          <input id={`${id}-title`} className="form-input" maxLength={255} placeholder="Unexplained childhood epilepsy" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-reason`}>Referral reason (optional)</label>
          <textarea id={`${id}-reason`} className="form-input form-textarea" rows={3} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {create.isError && <p className="form-error" role="alert">{apiErrorMessage(create.error, "The odyssey was not created. Try again.")}</p>}
      </form>
    </Modal>
  );
}
