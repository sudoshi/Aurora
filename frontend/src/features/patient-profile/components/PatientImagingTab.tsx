import { PatientImagingHistory } from "@/features/imaging/components/PatientImagingHistory";
import { studyTitle } from "@/features/imaging/lib/labels";
import type { ImagingStudy } from "../types/profile";
import { InlineActionMenu } from "./InlineActionMenu";

interface PatientImagingTabProps { studies: ImagingStudy[]; patientId: number }

/** The imaging tab of the record: the full history, with flag, task and discuss on each study. */
export default function PatientImagingTab({ studies, patientId }: PatientImagingTabProps) {
  if (studies.length === 0) {
    return <div className="empty-state"><h2 className="empty-title">No imaging studies</h2><p className="empty-message">Studies appear here when they are imported, or when an existing study is linked to this patient from Imaging.</p></div>;
  }
  return (
    <PatientImagingHistory personId={patientId} renderActions={(study) => <InlineActionMenu recordRef={`imaging:${study.id}`} domain="imaging" patientId={patientId} label={studyTitle(study)} />} />
  );
}
