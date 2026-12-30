import { useId, useState, type FormEvent } from "react";
import { apiErrorMessage } from "@/lib/api-error";
import { humanize } from "@/lib/dates";
import { useAddCriterion } from "../hooks/useClassification";
import { STRENGTHS, type AcmgCatalog, type AcmgStrength } from "../types";

interface AddCriterionFormProps {
  classificationId: number;
  catalog: AcmgCatalog;
  /** Codes already applied; each can count once. */
  applied: string[];
}

export function AddCriterionForm({ classificationId, catalog, applied }: AddCriterionFormProps) {
  const id = useId();
  const add = useAddCriterion(classificationId);
  const [code, setCode] = useState("");
  const [strength, setStrength] = useState<AcmgStrength>("supporting");
  const [rationale, setRationale] = useState("");

  const options = (category: "pathogenic" | "benign") =>
    Object.entries(catalog).filter(([key, def]) => def.category === category && !applied.includes(key));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!code) return;
    add.mutate(
      { code, applied_strength: strength, rationale: rationale.trim() || undefined },
      { onSuccess: () => { setCode(""); setRationale(""); } },
    );
  };

  return (
    <form onSubmit={submit}>
      <div className="form-group">
        <label className="form-label" htmlFor={`${id}-code`}>Add a criterion</label>
        <select id={`${id}-code`} className="form-input form-select" value={code} onChange={(e) => {
          setCode(e.target.value);
          if (e.target.value) setStrength(catalog[e.target.value].default_strength);
        }}>
          <option value="">Choose a criterion</option>
          {(["pathogenic", "benign"] as const).map((category) => (
            <optgroup key={category} label={category === "pathogenic" ? "Evidence for pathogenic" : "Evidence for benign"}>
              {options(category).map(([key, def]) => <option key={key} value={key}>{key}: {def.description}</option>)}
            </optgroup>
          ))}
        </select>
        {code && <p className="form-helper">{catalog[code].description}</p>}
      </div>
      {code && (
        <>
          <div className="form-grid">
            <div className="form-group">
              <label className="form-label" htmlFor={`${id}-strength`}>Strength</label>
              <select id={`${id}-strength`} className="form-input form-select" value={strength} onChange={(e) => setStrength(e.target.value as AcmgStrength)}>
                {STRENGTHS.map((s) => <option key={s} value={s}>{humanize(s)}{s === catalog[code].default_strength ? " (default)" : ""}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor={`${id}-why`}>Rationale (optional)</label>
              <input id={`${id}-why`} className="form-input" value={rationale} onChange={(e) => setRationale(e.target.value)} />
            </div>
          </div>
          <button type="submit" className="btn btn-secondary btn-sm" disabled={add.isPending}>{add.isPending ? "Adding" : `Add ${code}`}</button>
        </>
      )}
      {add.isError && <p className="form-error" role="alert">{apiErrorMessage(add.error, "The criterion was not added. Try again.")}</p>}
    </form>
  );
}
