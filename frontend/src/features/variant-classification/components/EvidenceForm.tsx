import { useId, useState, type FormEvent } from "react";
import { apiErrorMessage } from "@/lib/api-error";
import { useCreateClassification } from "../hooks/useClassification";
import type { VariantClassification } from "../types";

interface EvidenceFormProps {
  genomicVariantId: number;
  proteinChange?: string;
  onCreated: (classification: VariantClassification) => void;
  onCancel?: () => void;
}

/** Reads a proportion: undefined when blank, null when it is not a number from 0 to 1. */
function proportion(text: string): number | undefined | null {
  if (text.trim() === "") return undefined;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
}

const RANGE_ERROR = "Enter a number from 0 to 1.";

export function EvidenceForm({ genomicVariantId, proteinChange = "", onCreated, onCancel }: EvidenceFormProps) {
  const id = useId();
  const create = useCreateClassification(genomicVariantId);
  const [frequency, setFrequency] = useState("");
  const [revel, setRevel] = useState("");
  const [protein, setProtein] = useState(proteinChange);
  const af = proportion(frequency);
  const score = proportion(revel);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (af === null || score === null) return;
    create.mutate(
      { population_af: af, revel: score, protein_hgvs: protein.trim() || undefined },
      { onSuccess: onCreated },
    );
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className="form-grid">
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-af`}>Population allele frequency</label>
          <input id={`${id}-af`} className={`form-input ${af === null ? "error" : ""}`} inputMode="decimal" placeholder="0.00002" value={frequency}
            aria-invalid={af === null} aria-describedby={`${id}-af-help`} onChange={(e) => setFrequency(e.target.value)} />
          <p id={`${id}-af-help`} className={af === null ? "form-error" : "form-helper"}>{af === null ? RANGE_ERROR : "From gnomAD, not the allele fraction in this sample. Sets PM2, BS1 or BA1."}</p>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-revel`}>REVEL score</label>
          <input id={`${id}-revel`} className={`form-input ${score === null ? "error" : ""}`} inputMode="decimal" placeholder="0.85" value={revel}
            aria-invalid={score === null} aria-describedby={`${id}-revel-help`} onChange={(e) => setRevel(e.target.value)} />
          <p id={`${id}-revel-help`} className={score === null ? "form-error" : "form-helper"}>{score === null ? RANGE_ERROR : "Predicted effect of a missense change. Sets PP3 or BP4."}</p>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-protein`}>Protein change (HGVS)</label>
          <input id={`${id}-protein`} className="form-input" placeholder="p.Arg175His" maxLength={200} value={protein} aria-describedby={`${id}-protein-help`} onChange={(e) => setProtein(e.target.value)} />
          <p id={`${id}-protein-help`} className="form-helper">Compared with pathogenic ClinVar entries. Sets PS1 or PM5.</p>
        </div>
      </div>
      {create.isError && <p className="form-error mb-3" role="alert">{apiErrorMessage(create.error, "The classification was not created. Try again.")}</p>}
      <div className="page-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={create.isPending || af === null || score === null}>{create.isPending ? "Classifying" : "Classify variant"}</button>
        {onCancel && <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Cancel</button>}
        <span className="row-meta">All fields are optional. Criteria can be added by hand afterwards.</span>
      </div>
    </form>
  );
}
