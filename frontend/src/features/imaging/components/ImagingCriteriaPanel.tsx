import { useState } from "react";
import type { ImagingCriteriaType, ImagingCriterion } from "../types";
import { bodyPartName, modalityName } from "../lib/labels";

const TYPES: { value: ImagingCriteriaType; label: string; note: string }[] = [
  { value: "modality", label: "Modality", note: "CT, MRI, PET and others" },
  { value: "anatomy", label: "Body part", note: "Chest, abdomen, brain" },
  { value: "quantitative", label: "Measured feature", note: "A value above or below a limit" },
  { value: "ai_classification", label: "AI classification", note: "A label with its confidence" },
  { value: "dose", label: "Radiation dose", note: "The highest total dose" },
];
const MODALITIES = ["CT", "MR", "PT", "US", "CR", "DX", "MG", "XA", "NM", "RF"];
const BODY_PARTS = ["CHEST", "ABDOMEN", "BRAIN", "PELVIS", "SPINE", "HEAD", "NECK", "EXTREMITY", "BREAST", "HEART", "LUNG", "LIVER", "KIDNEY"];
const OPERATORS: { value: NonNullable<ImagingCriterion["operator"]>; label: string; symbol: string }[] = [
  { value: "gte", label: "At least", symbol: "≥" }, { value: "gt", label: "More than", symbol: ">" },
  { value: "lte", label: "At most", symbol: "≤" }, { value: "lt", label: "Less than", symbol: "<" }, { value: "eq", label: "Exactly", symbol: "=" },
];

interface ImagingCriteriaPanelProps { onAdd: (criterion: ImagingCriterion) => void; onCancel?: () => void; pending?: boolean }

/** Builds one imaging criterion, with no JSON to write. */
export function ImagingCriteriaPanel({ onAdd, onCancel, pending }: ImagingCriteriaPanelProps) {
  const [type, setType] = useState<ImagingCriteriaType>("modality");
  const [modality, setModality] = useState("CT");
  const [bodyPart, setBodyPart] = useState("CHEST");
  const [featureName, setFeatureName] = useState("");
  const [operator, setOperator] = useState<NonNullable<ImagingCriterion["operator"]>>("gte");
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState("HU");
  const [classification, setClassification] = useState("");
  const [confidence, setConfidence] = useState("80");
  const [dose, setDose] = useState("50");
  const [exclude, setExclude] = useState(false);

  const build = (): Omit<ImagingCriterion, "type" | "exclude"> | null => {
    switch (type) {
      case "modality": return { label: modalityName(modality), modality };
      case "anatomy": return { label: bodyPartName(bodyPart), bodyPart };
      case "quantitative": {
        if (!featureName.trim() || value.trim() === "" || !Number.isFinite(Number(value))) return null;
        const symbol = OPERATORS.find((o) => o.value === operator)?.symbol;
        return { label: `${featureName.trim()} ${symbol} ${value} ${unit.trim()}`.trim(), featureName: featureName.trim(), operator, value: Number(value), unit: unit.trim() };
      }
      case "ai_classification": {
        const percent = Number(confidence);
        if (!classification.trim() || !(percent >= 0 && percent <= 100)) return null;
        return { label: `${classification.trim()}, at least ${percent}% confidence`, classificationLabel: classification.trim(), minConfidence: percent / 100 };
      }
      case "dose": return Number(dose) > 0 ? { label: `Dose ≤ ${dose} Gy`, maxDoseGy: Number(dose) } : null;
    }
  };
  const criterion = build();

  return (
    <div>
      <div className="choice-list" role="group" aria-label="Kind of criterion">
        {TYPES.map((t) => <button key={t.value} type="button" className="choice" aria-pressed={type === t.value} onClick={() => setType(t.value)}><strong>{t.label}</strong>{t.note}</button>)}
      </div>
      <div className="form-grid" style={{ marginTop: 14 }}>
        {type === "modality" && <div className="form-group"><label className="form-label" htmlFor="ic-modality">Modality</label><select id="ic-modality" className="form-input form-select" value={modality} onChange={(e) => setModality(e.target.value)}>{MODALITIES.map((m) => <option key={m} value={m}>{modalityName(m) === m ? m : `${modalityName(m)} (${m})`}</option>)}</select></div>}
        {type === "anatomy" && <div className="form-group"><label className="form-label" htmlFor="ic-body">Body part</label><select id="ic-body" className="form-input form-select" value={bodyPart} onChange={(e) => setBodyPart(e.target.value)}>{BODY_PARTS.map((b) => <option key={b} value={b}>{bodyPartName(b)}</option>)}</select></div>}
        {type === "quantitative" && <>
          <div className="form-group"><label className="form-label" htmlFor="ic-feature">Feature</label><input id="ic-feature" className="form-input" placeholder="Tumor volume" value={featureName} onChange={(e) => setFeatureName(e.target.value)} /></div>
          <div className="form-group"><label className="form-label" htmlFor="ic-operator">Comparison</label><select id="ic-operator" className="form-input form-select" value={operator} onChange={(e) => setOperator(OPERATORS.find((o) => o.value === e.target.value)?.value ?? "gte")}>{OPERATORS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
          <div className="form-group"><label className="form-label" htmlFor="ic-value">Value</label><input id="ic-value" type="number" step="any" className="form-input" value={value} onChange={(e) => setValue(e.target.value)} /></div>
          <div className="form-group"><label className="form-label" htmlFor="ic-unit">Unit</label><input id="ic-unit" className="form-input" value={unit} onChange={(e) => setUnit(e.target.value)} /></div>
        </>}
        {type === "ai_classification" && <>
          <div className="form-group"><label className="form-label" htmlFor="ic-label">Classification</label><input id="ic-label" className="form-input" placeholder="Malignant" value={classification} onChange={(e) => setClassification(e.target.value)} /></div>
          <div className="form-group"><label className="form-label" htmlFor="ic-confidence">Lowest confidence (%)</label><input id="ic-confidence" type="number" min={0} max={100} className="form-input" value={confidence} onChange={(e) => setConfidence(e.target.value)} /></div>
        </>}
        {type === "dose" && <div className="form-group"><label className="form-label" htmlFor="ic-dose">Highest dose (Gy)</label><input id="ic-dose" type="number" min={0} step="any" className="form-input" value={dose} onChange={(e) => setDose(e.target.value)} /></div>}
      </div>
      <label className="form-check form-group"><input type="checkbox" checked={exclude} onChange={(e) => setExclude(e.target.checked)} />Exclude patients who match</label>
      <div className="toolbar">
        <button type="button" className="btn btn-primary" disabled={!criterion || pending} onClick={() => criterion && onAdd({ ...criterion, type, exclude, label: exclude ? `Exclude: ${criterion.label}` : criterion.label })}>{pending ? "Saving" : "Save criterion"}</button>
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>}
        <span className="section-note">{criterion ? `Reads as: ${exclude ? "Exclude: " : ""}${criterion.label}` : "Fill in the fields to finish the criterion."}</span>
      </div>
    </div>
  );
}
