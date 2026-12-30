import { Badge } from "@/components/ui/Badge";
import { formatDate, humanize } from "@/lib/dates";
import type { ImagingSegmentation, ImagingStudy } from "../types";
import { bodyPartName, formatValue, modalityName } from "../lib/labels";

export function StudyMetadata({ study, patient }: { study: ImagingStudy; patient: string }) {
  const fields: [string, string | number | null][] = [
    ["Patient", patient],
    ["Study date", formatDate(study.study_date)],
    ["Modality", study.modality && modalityName(study.modality) !== study.modality ? `${modalityName(study.modality)} (${study.modality})` : modalityName(study.modality)],
    ["Body part", bodyPartName(study.body_part ?? study.body_part_examined)],
    ["Series", study.num_series],
    ["Images", study.num_images],
    ["Accession number", study.accession_number],
    ["Study UID", study.study_instance_uid],
    ["Source", study.source_type ? humanize(study.source_type) : null],
    ["Images stored", study.status === "indexed" ? "Yes, in Orthanc" : study.example_scan ? "No. An example scan from a different person is shown instead" : "No"],
  ];
  return (
    <section className="panel" aria-labelledby="metadata-title">
      <div className="section-head"><h2 className="section-title" id="metadata-title">Study metadata</h2></div>
      <dl className="definition imaging-meta-dl">{fields.map(([label, value]) => [<dt key={`${label}t`}>{label}</dt>, <dd key={label} className={label === "Study UID" || label === "Accession number" ? "mono" : undefined}>{value === null || value === "" ? "Not recorded" : value}</dd>])}</dl>
    </section>
  );
}

export function StudySeries({ study }: { study: ImagingStudy }) {
  const series = study.series ?? [];
  return (
    <section aria-labelledby="series-title">
      <div className="section-head"><h2 className="section-title" id="series-title">Series</h2></div>
      {series.length === 0 ? <p className="section-note">No series is recorded for this study.</p> : (
        <div className="panel panel-flush table-wrap" tabIndex={0} role="region" aria-label="Series">
          <table className="data-table">
            <thead><tr><th scope="col">Number</th><th scope="col">Description</th><th scope="col">Modality</th><th scope="col" className="right">Images</th></tr></thead>
            <tbody>
              {series.map((s) => (
                <tr key={s.id}>
                  <td className="num">{s.series_number ?? "None"}</td>
                  <td className="strong">{s.series_description ?? s.description ?? "Not described"}{(s.manufacturer || s.slice_thickness_mm) && <span className="row-meta">{[s.manufacturer, s.manufacturer_model, s.slice_thickness_mm ? `${s.slice_thickness_mm} mm slices` : null].filter(Boolean).join(", ")}</span>}</td>
                  <td>{modalityName(s.modality)}</td>
                  <td className="num right">{s.num_images ?? s.num_instances ?? "Not recorded"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** 1 cm³ is 1,000 mm³; clinicians read lesion volume in cm³. */
function volume(value: ImagingSegmentation["volume_mm3"]): string {
  const mm3 = value === null ? Number.NaN : Number(value);
  return Number.isFinite(mm3) ? `${formatValue(mm3 / 1000)} cm³` : "Not recorded";
}

export function StudySegmentations({ segmentations }: { segmentations: ImagingSegmentation[] }) {
  const measured = segmentations.map((s) => Number(s.volume_mm3 ?? Number.NaN)).filter(Number.isFinite);
  return (
    <section aria-labelledby="segmentation-title">
      <div className="section-head">
        <h2 className="section-title" id="segmentation-title">Segmentations and volumes</h2>
        {measured.length > 1 && <span className="section-note">Total {volume(measured.reduce((sum, v) => sum + v, 0))}</span>}
      </div>
      {segmentations.length === 0 ? <p className="section-note">No lesion or organ is outlined on this study. Segmentations arrive with imported studies.</p> : (
        <div className="panel panel-flush table-wrap" tabIndex={0} role="region" aria-label="Segmentations">
          <table className="data-table">
            <thead><tr><th scope="col">Structure</th><th scope="col" className="right">Volume</th><th scope="col">Outlined by</th><th scope="col">Added</th></tr></thead>
            <tbody>
              {segmentations.map((s) => (
                <tr key={s.id}><td className="strong">{s.label ? humanize(s.label) : "Not named"}</td><td className="num right">{volume(s.volume_mm3)}</td><td>{s.algorithm ? <>{s.algorithm} {!/manual/i.test(s.algorithm) && <Badge variant="accent">Software</Badge>}</> : "Not recorded"}</td><td className="num">{formatDate(s.created_at?.slice(0, 10))}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
