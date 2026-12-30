import { Users } from "lucide-react";
import { patientIdentifier } from "@/lib/patientLabel";
import type { ExampleScan, ImagingStudy } from "../types";
import { modalityName, studyTitle } from "../lib/labels";
import { NoImages } from "./NoImages";
import OhifViewer from "./OhifViewer";

function ExampleScanNotice({ scan }: { scan: ExampleScan }) {
  return (
    <p className="notice notice-warning imaging-example-banner" role="note">
      <Users size={16} aria-hidden="true" />
      <span>
        <strong>Example scan from a different person.</strong> {scan.shows}. It does not show this patient's findings, and measurements drawn on it are not saved. Source: <a className="link" href={scan.source_url} target="_blank" rel="noreferrer">{scan.collection}, The Cancer Imaging Archive</a>, <a className="link" href={scan.license_url} target="_blank" rel="noreferrer">{scan.license}</a>.
      </span>
    </p>
  );
}

interface StudyImagesProps {
  study: ImagingStudy;
  personId?: number | null;
  patientLabel?: string;
}

/** The study's own images, a labelled example scan, or a note that there are none. */
export function StudyImages({ study, personId, patientLabel }: StudyImagesProps) {
  const studyLabel = [studyTitle(study), modalityName(study.modality)].filter(Boolean).join(" · ");
  if (study.status === "indexed") {
    return (
      <OhifViewer
        studyInstanceUid={study.study_instance_uid}
        studyId={study.id}
        personId={personId ?? study.person_id}
        studyLabel={studyLabel}
        patientLabel={patientLabel ?? (study.person_id == null ? "No linked patient" : patientIdentifier({ id: study.person_id }))}
      />
    );
  }
  if (!study.example_scan) return <NoImages />;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <ExampleScanNotice scan={study.example_scan} />
      {/* Without a studyId the viewer cannot save measurements to the patient. */}
      <OhifViewer
        studyInstanceUid={study.example_scan.study_instance_uid}
        studyLabel={`${study.example_scan.collection} example scan`}
        isExampleScan
      />
    </div>
  );
}
