import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useVariantInterpretation } from "../hooks/useDecisionSupport";
import { AdvisoryOutcome, EvidenceList } from "./AdvisoryOutcome";

const FIELDS = [
  { key: "gene", label: "Gene", placeholder: "BRCA1" },
  { key: "variant", label: "Variant", placeholder: "p.R1699W" },
  { key: "cancerType", label: "Cancer type (optional)", placeholder: "Breast" },
] as const;

export function VariantPanel() {
  const [values, setValues] = useState({ gene: "", variant: "", cancerType: "" });
  const { mutate, data, isPending, isError } = useVariantInterpretation();
  const result = data?.interpretation;
  const ready = values.gene.trim() !== "" && values.variant.trim() !== "";

  function submit(event: FormEvent) {
    event.preventDefault();
    if (ready) mutate({ gene: values.gene.trim(), variant: values.variant.trim(), cancerType: values.cancerType.trim() || undefined });
  }

  return (
    <div className="stack">
      <form className="ask-bar" onSubmit={submit}>
        {FIELDS.map(({ key, label, placeholder }) => (
          <div key={key} className="form-group">
            <label className="form-label" htmlFor={`copilot-${key}`}>{label}</label>
            <input id={`copilot-${key}`} className="form-input" placeholder={placeholder} value={values[key]} onChange={(event) => setValues({ ...values, [key]: event.target.value })} />
          </div>
        ))}
        <Button type="submit" variant="primary" disabled={!ready || isPending}>{isPending ? "Interpreting" : "Interpret variant"}</Button>
      </form>
      <AdvisoryOutcome isPending={isPending} isError={isError} data={data} intro="Describes a variant's clinical significance, targeted treatments and related trials. A formal ACMG classification is made under Variant analysis." failure="The variant could not be interpreted." degradedTitle="Variant interpretation degraded" degradedText="The language model is unavailable; variant interpretation could not be generated.">
        {result && (
          <article className="panel">
            <div className="section-head"><h3 className="section-title">{result.gene} {result.variant}</h3><Badge>{result.actionable ? "Actionable" : "Not actionable"}</Badge></div>
            <dl className="definition">
              <dt>Classification</dt><dd>{result.classification}</dd>
              <dt>Significance</dt><dd>{result.clinical_significance}</dd>
            </dl>
            <EvidenceList title="Targeted treatments" items={result.targeted_therapies} />
            <EvidenceList title="Related trials" items={result.clinical_trials} />
            <EvidenceList title="References" items={result.references ?? []} />
          </article>
        )}
      </AdvisoryOutcome>
    </div>
  );
}
