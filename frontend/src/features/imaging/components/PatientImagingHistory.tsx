import type { ReactNode } from "react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { formatDate } from "@/lib/dates";
import { usePatientStudies, usePatientTimeline } from "../hooks/useImaging";
import type { ImagingStudy, TimelineSummary } from "../types";
import { modalityName } from "../lib/labels";
import { ImagingCourse } from "./ImagingCourse";
import { MeasurementTrends } from "./MeasurementTrends";
import ResponseAssessmentPanel from "./ResponseAssessmentPanel";
import { StudyBrowser } from "./StudyBrowser";

function Summary({ summary }: { summary: TimelineSummary }) {
  const years = summary.imaging_span_days ? summary.imaging_span_days / 365.25 : 0;
  const items = [
    { label: "Studies", value: summary.total_studies },
    { label: "Modalities", value: new Set(summary.modalities.map(modalityName)).size },
    { label: "Measurements", value: summary.total_measurements },
    { label: "Treatments", value: summary.total_drugs },
    { label: years >= 1 ? "Years followed" : "Days followed", value: years >= 1 ? years.toFixed(1) : summary.imaging_span_days ?? 0 },
  ];
  return (
    <div>
      <div className="figures">{items.map((i) => <div key={i.label} className="figure"><span className="figure-value">{i.value}</span><span className="figure-label">{i.label}</span></div>)}</div>
      {summary.date_range.first && <p className="section-note" style={{ marginTop: 6 }}>First study {formatDate(summary.date_range.first)}, latest {formatDate(summary.date_range.last)}</p>}
    </div>
  );
}

/** Everything imaging holds for one patient: course, lesion trends, response and studies. */
export function PatientImagingHistory({ personId, renderActions }: { personId: number; renderActions?: (study: ImagingStudy) => ReactNode }) {
  const timeline = usePatientTimeline(personId);
  const studies = usePatientStudies(personId);

  if (timeline.isLoading || studies.isLoading) return <div role="status" className="stack" aria-label="Loading imaging history"><div className="skeleton" style={{ height: 64 }} /><div className="skeleton" style={{ height: 180 }} /></div>;
  if (timeline.isError || studies.isError || !timeline.data || !studies.data) {
    return <QueryErrorState message="Unable to load this patient's imaging history." onRetry={() => { void timeline.refetch(); void studies.refetch(); }} isRetrying={timeline.isFetching || studies.isFetching} />;
  }
  if (studies.data.length === 0) {
    return <div className="empty-state"><h2 className="empty-title">No imaging studies</h2><p className="empty-message">Studies appear here when they are imported, or when an existing study is linked to this patient from Imaging.</p></div>;
  }
  return (
    <div className="stack">
      <Summary summary={timeline.data.summary} />
      <ImagingCourse studies={timeline.data.studies} drugs={timeline.data.drug_exposures} personId={personId} />
      <MeasurementTrends personId={personId} />
      <ResponseAssessmentPanel personId={personId} studies={timeline.data.studies} />
      <StudyBrowser studies={studies.data} personId={personId} renderActions={renderActions} />
    </div>
  );
}
