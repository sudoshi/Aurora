import { useId, useState } from "react";
import { Trash2 } from "lucide-react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { useAddPhenotype, useDeletePhenotype, usePhenotypes } from "../hooks/useRareDisease";
import { HPO_FREQUENCY, HPO_ONSET, HPO_SEVERITY, type HpoTerm, type PhenotypeFeature } from "../types";
import { HpoAutocomplete } from "./HpoAutocomplete";

const MODIFIERS = [
  { key: "severity_hpo_id", label: "Severity", choices: HPO_SEVERITY },
  { key: "onset_hpo_id", label: "Onset", choices: HPO_ONSET },
  { key: "frequency_hpo_id", label: "Frequency", choices: HPO_FREQUENCY },
] as const;
type Modifiers = Partial<Record<(typeof MODIFIERS)[number]["key"], string>>;

function describeModifiers(feature: PhenotypeFeature): string {
  return [
    ...MODIFIERS.flatMap(({ key, label, choices }) => {
      const value = feature[key];
      return value ? [`${label}: ${(choices.find((c) => c.id === value)?.label ?? value).toLowerCase()}`] : [];
    }),
    ...(feature.evidence ? [`Evidence: ${feature.evidence}`] : []),
  ].join(". ");
}

/** Details of the chosen term, saved with it. */
function NewPhenotype({ term, odysseyId, onDone }: { term: HpoTerm; odysseyId: number; onDone: () => void }) {
  const id = useId();
  const add = useAddPhenotype(odysseyId);
  const [excluded, setExcluded] = useState(false);
  const [modifiers, setModifiers] = useState<Modifiers>({});
  const [evidence, setEvidence] = useState("");

  const submit = () => add.mutate(
    { hpo_id: term.id, hpo_label: term.label, excluded, ...(excluded ? {} : modifiers), ...(evidence.trim() ? { evidence: evidence.trim() } : {}) },
    { onSuccess: onDone },
  );

  return (
    <div className="panel panel-inset">
      <p className="mb-3"><strong>{term.label}</strong> <span className="mono">{term.id}</span></p>
      <label className="form-check"><input type="checkbox" checked={excluded} onChange={(e) => setExcluded(e.target.checked)} /> Looked for and not present</label>
      <div className="form-grid">
        {!excluded && MODIFIERS.map(({ key, label, choices }) => (
          <div key={key} className="form-group">
            <label className="form-label" htmlFor={`${id}-${key}`}>{label}</label>
            <select id={`${id}-${key}`} className="form-input form-select" value={modifiers[key] ?? ""} onChange={(e) => setModifiers((m) => ({ ...m, [key]: e.target.value || undefined }))}>
              <option value="">Not recorded</option>
              {choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </div>
        ))}
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-evidence`}>Evidence (optional)</label>
          <input id={`${id}-evidence`} className="form-input" maxLength={255} placeholder="EEG, 12 March" value={evidence} onChange={(e) => setEvidence(e.target.value)} />
        </div>
      </div>
      {add.isError && <p className="form-error" role="alert">{apiErrorMessage(add.error, "Unable to add phenotype. Please try again.")}</p>}
      <div className="page-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={add.isPending} onClick={submit}>{add.isPending ? "Adding" : "Add phenotype"}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

export function PhenotypeCapturePanel({ odysseyId }: { odysseyId: number }) {
  const { data: features, isLoading, isError, isFetching, refetch } = usePhenotypes(odysseyId);
  const remove = useDeletePhenotype(odysseyId);
  const [selected, setSelected] = useState<HpoTerm | null>(null);

  return (
    <section className="panel">
      <div className="section-head">
        <h2 className="section-title">Phenotype</h2>
        <span className="section-note">Findings in Human Phenotype Ontology (HPO) terms.</span>
      </div>
      <div className="stack">
        <HpoAutocomplete onSelect={setSelected} />
        {selected && <NewPhenotype key={selected.id} term={selected} odysseyId={odysseyId} onDone={() => setSelected(null)} />}
        {remove.isError && <p className="form-error" role="alert">{apiErrorMessage(remove.error, "Unable to remove phenotype. Please try again.")}</p>}
        {isLoading ? <div className="skeleton skeleton-text" role="status" aria-label="Loading phenotypes" />
          : isError ? <QueryErrorState compact message="Unable to load recorded phenotypes." onRetry={() => void refetch()} isRetrying={isFetching} />
          : !features?.length ? <p className="row-meta">No phenotypes recorded yet.</p>
          : (
            <ul className="rows">
              {features.map((f) => (
                <li key={f.id} className={`row phenotype ${f.excluded ? "is-excluded" : ""}`}>
                  <span className="row-main">
                    <span className="row-title">{f.hpo_label}</span>
                    <span className="row-meta mono">{f.hpo_id}</span>
                    {describeModifiers(f) && <span className="row-meta">{describeModifiers(f)}</span>}
                  </span>
                  {f.excluded && <span className="badge">Absent</span>}
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${f.hpo_label}`} disabled={remove.isPending} onClick={() => remove.mutate(f.id)}><Trash2 size={15} aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
          )}
      </div>
    </section>
  );
}
