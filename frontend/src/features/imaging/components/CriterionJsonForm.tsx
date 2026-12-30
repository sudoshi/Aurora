import { useState } from "react";
import type { ImagingCriteriaType } from "../types";
import { CRITERION_TYPE_NAMES } from "../lib/criteria";

interface CriterionJsonFormProps { onSave: (type: ImagingCriteriaType, definition: Record<string, unknown>) => void; pending: boolean }

function parseDefinition(text: string): Record<string, unknown> | string {
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return "The definition must be a JSON object.";
    return Object.fromEntries(Object.entries(parsed));
  } catch {
    return "The definition must be valid JSON.";
  }
}

/** For a definition the builder cannot express. */
export function CriterionJsonForm({ onSave, pending }: CriterionJsonFormProps) {
  const [type, setType] = useState<ImagingCriteriaType>("modality");
  const [text, setText] = useState('{\n  "modality": "CT"\n}');
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const result = parseDefinition(text);
    setError(typeof result === "string" ? result : null);
    if (typeof result !== "string") onSave(type, result);
  };
  return (
    <div>
      <div className="form-group"><label className="form-label" htmlFor="cj-type">Kind of criterion</label>
        <select id="cj-type" className="form-input form-select" value={type} onChange={(e) => setType(e.target.value as ImagingCriteriaType)}>{Object.entries(CRITERION_TYPE_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
      <div className="form-group"><label className="form-label" htmlFor="cj-text">Definition JSON</label>
        <textarea id="cj-text" rows={6} spellCheck={false} className="form-input form-textarea mono" value={text} onChange={(e) => setText(e.target.value)} />
        {error && <p role="alert" className="form-error">{error}</p>}</div>
      <button type="button" className="btn btn-primary" disabled={pending} onClick={save}>{pending ? "Saving" : "Save criterion"}</button>
    </div>
  );
}
