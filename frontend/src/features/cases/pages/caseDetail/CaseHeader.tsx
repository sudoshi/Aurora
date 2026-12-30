import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { PatientIdentity } from "@/components/ui/PatientIdentity";
import { StateBadge } from "@/components/ui/StateBadge";
import { apiErrorMessage } from "@/lib/api-error";
import { useAuthStore } from "@/stores/authStore";
import { useDeleteCase, useUpdateCase } from "../../hooks/useCases";
import { labelOf, OPEN_STATUSES, SPECIALTIES } from "../../options";
import type { CaseStatus, ClinicalCase } from "../../types/case";

function ConfirmClose({ clinicalCase, action, onClose }: { clinicalCase: ClinicalCase; action: "close" | "archive"; onClose: () => void }) {
  const navigate = useNavigate();
  const update = useUpdateCase();
  const archive = useDeleteCase();
  const pending = update.isPending || archive.isPending;
  const error = update.error ?? archive.error;
  const run = () => {
    if (action === "archive") archive.mutate(clinicalCase.id, { onSuccess: () => navigate("/cases") });
    else update.mutate({ id: clinicalCase.id, data: { status: "closed" } }, { onSuccess: onClose });
  };
  return (
    <Modal open onClose={onClose} title={action === "archive" ? "Archive case" : "Close case"} size="sm" footer={(
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Keep it open</button>
        <button type="button" className={action === "archive" ? "btn btn-danger" : "btn btn-primary"} disabled={pending} onClick={run}>{action === "archive" ? "Archive case" : "Close case"}</button>
      </>
    )}>
      <p className="case-confirm-title">{clinicalCase.title}</p>
      {clinicalCase.patient && <PatientIdentity patient={clinicalCase.patient} variant="confirmation" />}
      <p>{action === "archive"
        ? "An archived case leaves every list and cannot be opened until you restore it. To restore it, choose Archived in the status filter on Cases. The patient record is not affected."
        : "Closing locks the board inputs and stage. Decisions and discussion stay readable, and you can reopen the case."}</p>
      {error && <p className="form-error" role="alert">{apiErrorMessage(error, "Unable to change the case. Please try again.")}</p>}
    </Modal>
  );
}

export function CaseHeader({ clinicalCase, onEdit }: { clinicalCase: ClinicalCase; onEdit: () => void }) {
  const [confirm, setConfirm] = useState<"close" | "archive" | null>(null);
  const update = useUpdateCase();
  const userId = useAuthStore((s) => s.user?.id);
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const owns = isAdmin || clinicalCase.created_by === userId;
  const ended = clinicalCase.status === "closed" || clinicalCase.status === "archived";
  const editable = clinicalCase.can_update === true && !ended;
  const patient = clinicalCase.patient;
  const closeConfirm = useCallback(() => setConfirm(null), []);
  const setStatus = (status: CaseStatus) => {
    if (status === "closed") setConfirm("close");
    else update.mutate({ id: clinicalCase.id, data: { status } });
  };

  return (
    <header className="page-header" style={{ marginBottom: 0 }}>
      <div>
        <h1 className="page-title">{clinicalCase.title}</h1>
        <div className="meta-line" style={{ marginTop: 7 }}>
          {!patient && <span>{clinicalCase.patient_id ? "Patient details unavailable" : "No linked patient"}</span>}
          <span>{labelOf(SPECIALTIES, clinicalCase.specialty)}</span>
          {!editable && <StateBadge value={clinicalCase.status} />}
          {clinicalCase.urgency !== "routine" && <StateBadge value={clinicalCase.urgency} />}
        </div>
        {update.isError && <p className="form-error" role="alert">{apiErrorMessage(update.error, "Unable to change the status. Please try again.")}</p>}
      </div>
      <div className="page-actions">
        {editable && (
          <select className="form-input form-select select-quiet" aria-label="Case status" value={clinicalCase.status} disabled={update.isPending} onChange={(e) => setStatus(e.target.value as CaseStatus)}>
            {OPEN_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        )}
        {editable && <button type="button" className="btn btn-secondary" onClick={onEdit}>Edit case</button>}
        {clinicalCase.status === "closed" && owns && <button type="button" className="btn btn-secondary" disabled={update.isPending} onClick={() => setStatus("active")}>Reopen case</button>}
        {owns && <button type="button" className="btn btn-ghost case-archive" disabled={update.isPending} onClick={() => setConfirm("archive")}>Archive</button>}
      </div>
      {confirm && <ConfirmClose clinicalCase={clinicalCase} action={confirm} onClose={closeConfirm} />}
    </header>
  );
}
