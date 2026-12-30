import { useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { TabBar, TabPanel } from "@/components/ui/Tabs";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/dates";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import { FeatureTable } from "../components/FeatureTable";
import { LinkStudiesDialog } from "../components/LinkStudiesDialog";
import MeasurementPanel from "../components/MeasurementPanel";
import { NoImages } from "../components/NoImages";
import { StudyImages } from "../components/StudyImages";
import { StudyMetadata, StudySegmentations, StudySeries } from "../components/StudyDetails";
import { useExtractNlp, useImagingFeatures, useImagingStudy, useIndexSeries } from "../hooks/useImaging";
import { usePatientLabels } from "@/features/workspace/usePatientLabels";
import type { ImagingStudy } from "../types";
import { hasImages } from "../lib/images";
import { bodyPartName, modalityName, plural, studyTitle } from "../lib/labels";

function StudyActions({ study, onLink }: { study: ImagingStudy; onLink: () => void }) {
  const beta = isSyntheticBeta();
  const index = useIndexSeries();
  const extract = useExtractNlp();
  return (
    <>
      <div className="page-actions">
        <button type="button" className="btn btn-secondary" onClick={onLink}>Link to patient</button>
        <button type="button" className="btn btn-secondary" disabled={beta || index.isPending} aria-describedby={beta ? "index-reason" : undefined} onClick={() => index.mutate(study.id)}>{index.isPending ? "Indexing" : "Index series"}</button>
        <button type="button" className="btn btn-secondary" disabled={extract.isPending} onClick={() => extract.mutate(study.id)}>{extract.isPending ? "Extracting" : "Extract features"}</button>
      </div>
      {beta && <p className="section-note imaging-beta-note" id="index-reason">Indexing series is off in this synthetic beta. Studies cannot be added from an image archive.</p>}
      <div role="status" style={{ flexBasis: "100%" }}>
        {index.isSuccess && <p className="notice">{index.data.indexed} series added, {index.data.updated} updated.</p>}
        {index.isError && <p className="notice notice-critical">{apiErrorMessage(index.error, "Unable to index the series. Please try again.")}</p>}
        {extract.isSuccess && <p className="notice">{plural(extract.data.extracted, "feature")} extracted. Review them under Features.</p>}
        {extract.isError && <p className="notice notice-warning">{apiErrorMessage(extract.error, "Feature extraction is unavailable. Earlier results are unchanged.")}</p>}
      </div>
    </>
  );
}

function StudyFeatures({ studyId }: { studyId: number }) {
  const { data, isLoading, isError, isFetching, refetch } = useImagingFeatures({ study_id: studyId, per_page: 50 });
  if (isLoading) return <div role="status" className="skeleton skeleton-card" aria-label="Loading features" />;
  if (isError || !data) return <QueryErrorState message="Unable to load the features." onRetry={() => refetch()} isRetrying={isFetching} />;
  if (data.data.length === 0) return <div className="empty-state"><h2 className="empty-title">No feature yet</h2><p className="empty-message">Extract features asks the AI service to describe this study from its recorded measurements. Results need review.</p></div>;
  return <FeatureTable features={data.data} />;
}

export default function ImagingStudyPage() {
  const { id } = useParams<{ id: string }>();
  const studyId = Number(id) || 0;
  const [params, setParams] = useSearchParams();
  const [linking, setLinking] = useState(false);
  const location = useLocation();
  const state: unknown = location.state;
  const fromPatient = state && typeof state === "object" && "fromPatient" in state && typeof state.fromPatient === "number" ? state.fromPatient : null;
  const { data: study, isLoading, isError, isFetching, refetch } = useImagingStudy(studyId);
  const nameOf = usePatientLabels("family");

  if (isLoading) return <div role="status" className="stack" aria-label="Loading study"><div className="skeleton skeleton-heading" /><div className="skeleton" style={{ height: 320 }} /></div>;
  if (isError || !study) {
    return (
      <div className="stack">
        <QueryErrorState message="Unable to open this study. It may not exist." onRetry={() => refetch()} isRetrying={isFetching} />
        <Link className="link" to="/imaging">All imaging studies</Link>
      </div>
    );
  }

  const viewable = hasImages(study);
  const tabs = [
    ...(viewable ? [{ id: "viewer", label: "Images" }] : []),
    { id: "measurements", label: "Measurements" },
    { id: "segmentations", label: `Segmentations (${study.segmentations?.length ?? 0})` },
    { id: "features", label: "Features" },
    { id: "metadata", label: "Metadata" },
  ];
  const tab = tabs.find((t) => t.id === params.get("tab"))?.id ?? tabs[0].id;
  const patientId = study.person_id;
  const example = study.status !== "indexed" && Boolean(study.example_scan);
  const imageState = study.status === "indexed"
    ? { label: plural(study.num_images ?? 0, "image"), tone: "is-indexed" }
    : example
      ? { label: "Example scan", tone: "is-example" }
      : { label: "Not stored", tone: "" };

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div className="imaging-study-heading">
          <h1 className="page-title">{studyTitle(study)}</h1>
          <p className="page-subtitle">
            {[modalityName(study.modality), bodyPartName(study.body_part ?? study.body_part_examined), formatDate(study.study_date)].filter(Boolean).join(", ")}
            {patientId && <>. <Link className="link" to={`/profiles/${patientId}`}>{nameOf(patientId)}</Link>, <Link className="link" to={`/imaging?tab=timeline&patient=${patientId}`}>all imaging</Link></>}
          </p>
          {fromPatient !== null && fromPatient !== patientId && <Link className="link" to={`/profiles/${fromPatient}`}>Back to {nameOf(fromPatient)}</Link>}
          <div className="imaging-id-strip" aria-label="Study identifiers">
            <span className={`imaging-status-pill ${imageState.tone}`.trim()}>{imageState.label}</span>
            {study.num_series !== null && (
              <span className="imaging-id-chip">
                <span className="imaging-id-label">Series</span>
                <span className="imaging-id-value">{study.num_series}</span>
              </span>
            )}
            {study.accession_number && (
              <span className="imaging-id-chip">
                <span className="imaging-id-label">Accession</span>
                <span className="imaging-id-value mono">{study.accession_number}</span>
              </span>
            )}
            {study.study_instance_uid && (
              <span className="imaging-id-chip">
                <span className="imaging-id-label">Study UID</span>
                <span className="imaging-id-value mono" title={study.study_instance_uid}>{study.study_instance_uid}</span>
              </span>
            )}
          </div>
        </div>
        <StudyActions study={study} onLink={() => setLinking(true)} />
      </header>
      {!viewable && <NoImages />}
      <TabBar tabs={tabs} activeTab={tab} onTabChange={(next) => setParams(next === tabs[0].id ? {} : { tab: next }, { replace: true, state: location.state })} />
      <TabPanel id="viewer" active={tab === "viewer"}><StudyImages study={study} personId={patientId} patientLabel={patientId ? nameOf(patientId) : undefined} /></TabPanel>
      <TabPanel id="measurements" active={tab === "measurements"}>
        <MeasurementPanel key={`${studyId}-${patientId}`} studyId={studyId} patientLabel={nameOf(patientId)}
          studyDate={study.study_date} example={example} />
      </TabPanel>
      <TabPanel id="segmentations" active={tab === "segmentations"}><StudySegmentations segmentations={study.segmentations ?? []} /></TabPanel>
      <TabPanel id="features" active={tab === "features"}><StudyFeatures studyId={studyId} /></TabPanel>
      <TabPanel id="metadata" active={tab === "metadata"}><div className="stack"><StudyMetadata study={study} patient={nameOf(patientId)} /><StudySeries study={study} /></div></TabPanel>
      {linking && <LinkStudiesDialog studyIds={[studyId]} studies={[study]} onClose={() => setLinking(false)} />}
    </div>
  );
}
