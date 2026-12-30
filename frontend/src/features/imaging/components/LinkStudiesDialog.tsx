import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { PatientIdentity } from "@/components/ui/PatientIdentity";
import { toast } from "@/components/ui/Toast";
import { useRoster } from "@/features/workspace/api";
import { usePatientLabels } from "@/features/workspace/usePatientLabels";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/dates";
import { useBulkLinkStudies, useLinkStudyToPerson } from "../hooks/useImaging";
import { plural, studyTitle } from "../lib/labels";
import type { ImagingStudy } from "../types";
import { PatientSelect } from "./PatientSelect";

interface LinkStudiesDialogProps {
  studyIds: number[];
  studies: ImagingStudy[];
  onClose: () => void;
  onLinked?: () => void;
}

/** Keep the source studies and the destination visible during review.
 * A refreshed page can no longer contain a study the user selected. */
export function LinkStudiesDialog({ studyIds, studies, onClose, onLinked }: LinkStudiesDialogProps) {
  const [patient, setPatient] = useState<number | null>(null);
  const review = useRef<HTMLDivElement>(null);
  const roster = useRoster();
  const nameOf = usePatientLabels("family");
  const one = useLinkStudyToPerson();
  const many = useBulkLinkStudies();
  const pending = one.isPending || many.isPending;
  const error = one.error ?? many.error;
  const selected = studyIds.map(id => studies.find(study => study.id === id));
  const complete = selected.length > 0 && selected.every(Boolean);
  const target = !roster.isError && roster.data?.find(person => person.id === patient);
  const count = plural(studyIds.length, "study", "studies");
  const moving = selected.some(study => study?.person_id != null && study.person_id !== patient);

  // When zoomed, keep the action in the same reading flow as the destination
  // and the consequence. Never float Link above a warning below the fold.
  useLayoutEffect(() => {
    const group = review.current;
    if (!target || !group) return;
    const reveal = () => group.scrollIntoView?.({ block: "end" });
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    // Name wrapping and font loading can change the height after selection.
    const observer = new ResizeObserver(reveal);
    observer.observe(group);
    return () => observer.disconnect();
  }, [target]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!target || pending || !complete) return;
    const onSuccess = () => { toast.success(`${count} linked.`); onLinked?.(); onClose(); };
    if (studyIds.length === 1) one.mutate({ studyId: studyIds[0], personId: target.id }, { onSuccess });
    else many.mutate({ studyIds, personId: target.id }, { onSuccess });
  };

  return (
    <Modal open onClose={onClose} size="lg"
      title={studyIds.length === 1 ? "Link this study to a patient" : `Link ${count} to a patient`}>
      <form id="link-studies" className="stack" onSubmit={submit}>
        <div className="neo-well link-study-review">
          <h3 className="section-title">Selected studies</h3>
          <ul className="rows">
            {selected.map(study => study && (
              <li key={study.id} className="row">
                <div className="row-main">
                  <strong className="row-title">{studyTitle(study)}</strong>
                  <span className="row-meta">Study {study.id} · {formatDate(study.study_date)}{study.accession_number && ` · Accession ${study.accession_number}`}</span>
                  <span className="row-meta">{study.person_id ? `Now linked to ${nameOf(study.person_id)}.` : "Not linked"}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
        {!complete && <p role="alert" className="notice notice-warning">The selected studies changed. Close this dialog and select them again.</p>}
        <div className="stack link-study-destination" ref={review}>
          <div className="form-group">
            <label className="form-label" htmlFor="link-patient">Patient</label>
            <PatientSelect id="link-patient" label="Patient" empty="Choose a patient" value={patient} disabled={pending}
              onChange={(id) => { one.reset(); many.reset(); setPatient(id); }} />
          </div>
          {target && (
            <section className="stack" aria-labelledby="link-title">
              <h3 id="link-title" className="section-title">Destination record</h3>
              <PatientIdentity id="link-destination" patient={target} variant="confirmation" />
            </section>
          )}
          {patient !== null && !target && <p className="notice notice-warning" role="alert">The destination record is unavailable. Choose a patient again.</p>}
          <p id="link-consequence" className={target && moving ? "notice notice-warning notice-compact" : "section-note"}>
            The {studyIds.length === 1 ? "study" : "studies"} and all measurements move to the record you choose.
            {target && moving && " This replaces the current patient link. Verify the destination before continuing."}
          </p>
          {error && <p role="alert" className="form-error">{apiErrorMessage(error, "Unable to link. Please try again.")}</p>}
          <div className="link-study-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>{pending ? "Close" : "Cancel"}</button>
            <button type="submit" className="btn btn-primary" disabled={!complete || !target || pending}
              aria-describedby={target ? "link-title link-destination link-consequence" : "link-consequence"}>
              {pending ? "Linking" : "Link"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
