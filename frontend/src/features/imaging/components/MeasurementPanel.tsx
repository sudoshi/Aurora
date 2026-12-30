import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { toast } from "@/components/ui/Toast";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/dates";
import { useAiExtractMeasurements, useDeleteMeasurement, useStudyMeasurements, useSuggestTemplate } from "../hooks/useImaging";
import type { ImagingMeasurement } from "../types";
import { bodyPartName, formatValue, measurementTypeName, plural } from "../lib/labels";
import { MEASUREMENT_TEMPLATES, type TemplateField } from "../lib/templates";
import { MeasurementForm } from "./MeasurementForm";

/** Says who made a value. An unattributed one is not assumed to be a clinician's. */
function SourceBadge({ measurement }: { measurement: ImagingMeasurement }) {
  if (measurement.source === "computed" || (measurement.source === null && measurement.algorithm_name)) {
    return <Badge variant="accent" title="Made by software. Check it before any clinical use.">AI / computed</Badge>;
  }
  return measurement.source === "clinician" ? <Badge>Clinician</Badge> : <Badge variant="inactive" title="The source was not recorded.">Unspecified</Badge>;
}

const SUGGESTED = -1;

function Templates({ studyId, onPick }: { studyId: number; onPick: (field: TemplateField) => void }) {
  const suggestion = useSuggestTemplate(studyId);
  const [chosen, setChosen] = useState(SUGGESTED);
  const suggested = suggestion.data;
  const fields: TemplateField[] = chosen === SUGGESTED
    ? (suggested?.fields ?? []).map((f) => ({ ...f, isTarget: f.type === "longest_diameter" && suggested?.template.includes("recist") }))
    : MEASUREMENT_TEMPLATES[chosen].fields;
  return (
    <section className="panel" aria-labelledby="templates-title">
      <div className="section-head"><h2 className="section-title" id="templates-title">Start from a template</h2><span className="section-note">Choose a set, then the value to enter.</span></div>
      <div className="choice-list">
        <button type="button" className="choice" aria-pressed={chosen === SUGGESTED} onClick={() => setChosen(SUGGESTED)}><strong>Suggested for this study</strong>{suggestion.isError ? "Not available right now" : "From its modality and body part"}</button>
        {MEASUREMENT_TEMPLATES.map((t, i) => <button key={t.label} type="button" className="choice" aria-pressed={chosen === i} onClick={() => setChosen(i)}><strong>{t.label}</strong>{t.description}</button>)}
      </div>
      <div className="toolbar imaging-template-chips">
        {fields.map((f) => <button key={f.name} type="button" className="filter-chip" onClick={() => onPick(f)}>{f.name} ({f.unit})</button>)}
      </div>
    </section>
  );
}

/** The measurements of one study: read, add, correct, remove, or gather by software. */
interface PanelProps {
  studyId: number;
  patientLabel: string;
  studyDate: string | null;
  example: boolean;
}

export default function MeasurementPanel({ studyId, patientLabel, studyDate, example }: PanelProps) {
  const { data, isLoading, isError, isFetching, refetch } = useStudyMeasurements(studyId);
  const remove = useDeleteMeasurement();
  const extract = useAiExtractMeasurements();
  const [volume, setVolume] = useState<"tumor_volume" | "organ_volume">("tumor_volume");
  const [editor, setEditor] = useState<{ field?: TemplateField; measurement?: ImagingMeasurement } | null>(null);
  const [removing, setRemoving] = useState<ImagingMeasurement | null>(null);
  if (isError) {
    return <QueryErrorState message="Unable to load the measurements." onRetry={() => refetch()} isRetrying={isFetching} />;
  }
  const context = (
    <div className="imaging-commit-context" id="measurement-context">
      <strong>{patientLabel}</strong>
      <span>Study {studyId} · {studyDate ? formatDate(studyDate) : "Date unknown"}</span>
      {example && <span className="text-warning">The example scan is from a different person.</span>}
    </div>
  );

  return (
    <div className="stack">
      <section aria-labelledby="values-title">
        <div className="section-head">
          <h2 className="section-title" id="values-title">Recorded values</h2>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditor({})}>Add measurement</button>
        </div>
        {isLoading && <div role="status" className="skeleton skeleton-card" aria-label="Loading measurements" />}
        {data?.length === 0 && <div className="empty-state"><h3 className="empty-title">No measurement yet</h3><p className="empty-message">Add a value, or start from a template below.</p></div>}
        {data && data.length > 0 && (
          <div className="panel panel-flush table-wrap" tabIndex={0} role="region" aria-label="Measurements">
            <table className="data-table">
              <thead><tr><th scope="col">Measurement</th><th scope="col" className="right">Value</th><th scope="col">Site</th><th scope="col">Target</th><th scope="col">Source</th><th scope="col">Date</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {data.map((m) => (
                  <tr key={m.id}>
                    <td className="strong">{measurementTypeName(m.measurement_name)}{m.measurement_type !== m.measurement_name && <span className="row-meta">{measurementTypeName(m.measurement_type)}</span>}</td>
                    <td className="num right" style={{ whiteSpace: "nowrap" }}>{formatValue(m.value_as_number)} {m.unit}</td>
                    <td>{[bodyPartName(m.body_site), m.laterality?.toLowerCase()].filter(Boolean).join(", ")}</td>
                    <td>{m.is_target_lesion ? `Lesion${m.target_lesion_number ? ` ${m.target_lesion_number}` : ""}` : "No"}</td>
                    <td><SourceBadge measurement={m} />{m.confidence !== null && <span className="row-meta">{Math.round(m.confidence * 100)}% confidence</span>}</td>
                    <td className="num" style={{ whiteSpace: "nowrap" }}>{formatDate(m.measured_at)}</td>
                    <td className="right" style={{ whiteSpace: "nowrap" }}>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditor({ measurement: m })} aria-label={`Edit ${m.measurement_name}`}>Edit</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRemoving(m)} aria-label={`Remove ${m.measurement_name}`}>Remove</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Templates studyId={studyId} onPick={(field) => setEditor({ field })} />

      <section className="panel imaging-ai-panel" aria-labelledby="extract-title">
        <div className="section-head"><h2 className="section-title" id="extract-title">Work out a volume</h2><Badge variant="accent">AI service</Badge></div>
        <p className="section-note" style={{ marginBottom: 10 }}>Combines the values already recorded for this study. The images are not read. The result is saved as computed and needs review.</p>
        <div className="toolbar">
          <select className="form-input form-select" aria-label="Volume to work out" value={volume} onChange={(e) => setVolume(e.target.value === "organ_volume" ? "organ_volume" : "tumor_volume")}><option value="tumor_volume">Tumor volume</option><option value="organ_volume">Organ volume</option></select>
          <button type="button" className="btn btn-secondary" disabled={extract.isPending} onClick={() => extract.mutate({ studyId, measurementType: volume })}>{extract.isPending ? "Working" : "Extract measurements"}</button>
        </div>
        {extract.isSuccess && <p role="status" className="notice" style={{ marginTop: 10 }}>{plural(extract.data.extracted, "measurement")} added.</p>}
        {extract.isError && <p role="alert" className="notice notice-warning" style={{ marginTop: 10 }}>{apiErrorMessage(extract.error, "Measurement extraction is unavailable. Recorded values are unchanged.")}</p>}
      </section>

      {editor && <MeasurementForm studyId={studyId} context={context} {...editor} onClose={() => setEditor(null)} />}
      <Modal open={removing !== null} onClose={() => setRemoving(null)} title="Remove this measurement?" size="lg" footer={<>
        {context}
        <button type="button" className="btn btn-ghost" onClick={() => setRemoving(null)}>Keep it</button>
        <button type="button" className="btn btn-danger" aria-describedby="measurement-context" disabled={remove.isPending} onClick={() => removing && remove.mutate(removing.id, { onSuccess: () => { toast.success("Measurement removed."); setRemoving(null); }, onError: (e) => toast.error(apiErrorMessage(e, "Unable to remove the measurement.")) })}>Remove measurement</button>
      </>}>
        {removing && <p>{measurementTypeName(removing.measurement_name)}, {formatValue(removing.value_as_number)} {removing.unit}. Trends and response will no longer use it.</p>}
      </Modal>
    </div>
  );
}
