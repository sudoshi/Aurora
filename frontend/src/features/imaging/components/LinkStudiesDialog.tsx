import { useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/Toast";
import { apiErrorMessage } from "@/lib/api-error";
import { useBulkLinkStudies, useLinkStudyToPerson } from "../hooks/useImaging";
import { plural } from "../lib/labels";
import { PatientSelect } from "./PatientSelect";

interface LinkStudiesDialogProps { studyIds: number[]; currentPatient?: string; onClose: () => void; onLinked?: () => void }

/** Moves one study, or several, to the right patient. */
export function LinkStudiesDialog({ studyIds, currentPatient, onClose, onLinked }: LinkStudiesDialogProps) {
  const [patient, setPatient] = useState<number | null>(null);
  const one = useLinkStudyToPerson();
  const many = useBulkLinkStudies();
  const pending = one.isPending || many.isPending;
  const error = one.error ?? many.error;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (patient === null) return;
    const onSuccess = () => { toast.success(`${plural(studyIds.length, "study", "studies")} linked.`); onLinked?.(); onClose(); };
    if (studyIds.length === 1) one.mutate({ studyId: studyIds[0], personId: patient }, { onSuccess });
    else many.mutate({ studyIds, personId: patient }, { onSuccess });
  };

  return (
    <Modal open onClose={onClose} title={studyIds.length === 1 ? "Link this study to a patient" : `Link ${studyIds.length} studies to a patient`} footer={<>
      <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button type="submit" form="link-studies" className="btn btn-primary" disabled={patient === null || pending}>{pending ? "Linking" : "Link"}</button>
    </>}>
      <form id="link-studies" onSubmit={submit}>
        <p className="section-note" style={{ marginBottom: 14 }}>
          {currentPatient ? `Now linked to ${currentPatient}. ` : ""}The {studyIds.length === 1 ? "study" : "studies"} and all measurements move to the record you choose. Check the name on the original images first.
        </p>
        <label className="form-label" htmlFor="link-patient">Patient</label>
        <PatientSelect id="link-patient" label="Patient" empty="Choose a patient" value={patient} onChange={setPatient} />
        {error && <p role="alert" className="form-error">{apiErrorMessage(error, "Unable to link. Please try again.")}</p>}
      </form>
    </Modal>
  );
}
