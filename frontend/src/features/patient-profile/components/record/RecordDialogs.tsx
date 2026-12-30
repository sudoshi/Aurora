import { useId, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { PatientIdentity } from "@/components/ui/PatientIdentity";
import { apiErrorMessage } from "@/lib/api-error";
import { useAuthStore } from "@/stores/authStore";
import { useCreateFlag, useCreateTask } from "../../hooks/useCollaboration";
import type { ClinicalDomain, FlagSeverity, TaskPriority } from "../../types/collaboration";
import { useRecordPanel } from "./RecordPanelContext";

function RecordSubject({ patientId }: { patientId: number }) {
  const patient = useRecordPanel()?.patient;
  return patient?.id === patientId
    ? <PatientIdentity patient={patient} variant="confirmation" />
    : <p className="section-note">Patient ID {patientId}</p>;
}

interface FlagDialogProps {
  patientId: number;
  domain: ClinicalDomain;
  refs: string[];
  subject?: string;
  onClose: () => void;
}

export function FlagDialog({ patientId, domain, refs, subject, onClose }: FlagDialogProps) {
  const id = useId();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState<FlagSeverity>("attention");
  const [remaining, setRemaining] = useState(refs);
  const create = useCreateFlag(patientId);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    let left = remaining;
    try {
      for (const ref of remaining) {
        await create.mutateAsync({ domain, record_ref: ref, severity, title: title.trim(), description: description.trim() || undefined });
        left = left.filter((r) => r !== ref);
      }
      onClose();
    } catch {
      // A retry sends only the flags that were not saved.
      setRemaining(left);
    }
  };

  return (
    <Modal open onClose={onClose} title={refs.length > 1 ? `Flag ${refs.length} records` : "Flag for review"} footer={
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form={id} className="btn btn-primary" disabled={!title.trim() || create.isPending}>{create.isPending ? "Saving" : "Save flag"}</button>
      </>
    }>
      <form id={id} className="stack" onSubmit={(e) => void submit(e)}>
        <RecordSubject patientId={patientId} />
        {subject && <p className="row-meta">{subject}</p>}
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-title`}>What needs review</label>
          <input id={`${id}-title`} className="form-input" value={title} maxLength={255} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-severity`}>Severity</label>
          <select id={`${id}-severity`} className="form-input form-select" value={severity} onChange={(e) => setSeverity(e.target.value as FlagSeverity)}>
            <option value="critical">Critical</option>
            <option value="attention">Attention</option>
            <option value="informational">Informational</option>
          </select>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-text`}>Detail (optional)</label>
          <textarea id={`${id}-text`} className="form-input form-textarea" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {create.isError && <p className="form-error" role="alert">{apiErrorMessage(create.error, "The flag was not saved. Try again.")}</p>}
      </form>
    </Modal>
  );
}

interface TaskDialogProps {
  patientId: number;
  domain?: ClinicalDomain;
  recordRef?: string;
  subject?: string;
  onClose: () => void;
}

export function TaskDialog({ patientId, domain, recordRef, subject, onClose }: TaskDialogProps) {
  const id = useId();
  const user = useAuthStore((s) => s.user);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("normal");
  const [mine, setMine] = useState(true);
  const create = useCreateTask(patientId);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(
      { title: title.trim(), domain, record_ref: recordRef, due_date: due || undefined, priority, assigned_to: mine ? user?.id : undefined },
      { onSuccess: onClose },
    );
  };

  return (
    <Modal open onClose={onClose} title="Create task" footer={
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form={id} className="btn btn-primary" disabled={!title.trim() || create.isPending}>{create.isPending ? "Saving" : "Save task"}</button>
      </>
    }>
      <form id={id} className="stack" onSubmit={submit}>
        <RecordSubject patientId={patientId} />
        {subject && <p className="row-meta">{subject}</p>}
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-title`}>Task</label>
          <input id={`${id}-title`} className="form-input" value={title} maxLength={255} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label" htmlFor={`${id}-due`}>Due date</label>
            <input id={`${id}-due`} type="date" className="form-input" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor={`${id}-priority`}>Priority</label>
            <select id={`${id}-priority`} className="form-input form-select" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
              <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
            </select>
          </div>
        </div>
        <label className="form-check"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />Assign to me</label>
        {create.isError && <p className="form-error" role="alert">{apiErrorMessage(create.error, "The task was not saved. Try again.")}</p>}
      </form>
    </Modal>
  );
}
