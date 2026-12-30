import { useId, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { apiErrorMessage } from "@/lib/api-error";
import { useCreateCriterion, useUpdateCriterion } from "../hooks/useGenomics";
import type { GenomicCohortCriterion } from "../types";
import {
  CRITERIA_TYPES, EMPTY_FORM, MSI_STATUSES, PATHOGENICITY_CLASSES, TMB_OPERATORS,
  describeCriterion, fromDefinition, isComplete, toDefinition, type CriterionForm, type TmbOperator,
} from "../utils/criteria";

interface FieldsProps {
  id: string;
  form: CriterionForm;
  set: (next: Partial<CriterionForm>) => void;
}

function TypeFields({ id, form, set }: FieldsProps) {
  const text = (key: "gene" | "hgvs" | "gene1" | "gene2" | "regimen", label: string, placeholder: string, upper = false) => (
    <div className="form-group">
      <label className="form-label" htmlFor={`${id}-${key}`}>{label}</label>
      <input id={`${id}-${key}`} className="form-input" placeholder={placeholder} value={form[key]} onChange={(e) => set({ [key]: upper ? e.target.value.toUpperCase() : e.target.value })} />
    </div>
  );
  switch (form.type) {
    case "gene_mutation":
      return <div className="form-grid">{text("gene", "Gene", "EGFR", true)}{text("hgvs", "Variant (optional)", "p.Leu858Arg")}</div>;
    case "fusion":
      return <div className="form-grid">{text("gene1", "First gene", "ALK", true)}{text("gene2", "Second gene (optional)", "EML4", true)}</div>;
    case "treatment_episode":
      return text("regimen", "Regimen", "Osimertinib");
    case "tmb":
      return (
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label" htmlFor={`${id}-op`}>Comparison</label>
            <select id={`${id}-op`} className="form-input form-select" value={form.tmbOperator} onChange={(e) => set({ tmbOperator: e.target.value as TmbOperator })}>
              {Object.entries(TMB_OPERATORS).map(([value, sign]) => <option key={value} value={value}>{sign}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor={`${id}-tmb`}>Mutations per megabase</label>
            <input id={`${id}-tmb`} type="number" min={0} step="any" className="form-input" value={form.tmbValue} onChange={(e) => set({ tmbValue: e.target.value })} />
          </div>
        </div>
      );
    case "msi":
      return (
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-msi`}>Status</label>
          <select id={`${id}-msi`} className="form-input form-select" value={form.msiStatus} onChange={(e) => set({ msiStatus: e.target.value })}>
            {Object.entries(MSI_STATUSES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      );
    case "pathogenicity":
      return (
        <fieldset className="form-group">
          <legend className="form-label">Recorded classification</legend>
          {PATHOGENICITY_CLASSES.map((c) => (
            <label key={c} className="form-check">
              <input type="checkbox" checked={form.classes.includes(c)} onChange={(e) => set({ classes: e.target.checked ? [...form.classes, c] : form.classes.filter((x) => x !== c) })} /> {c}
            </label>
          ))}
        </fieldset>
      );
  }
}

/** Creates a criterion, or edits the one it is given. */
export function CriterionDialog({ criterion, onClose }: { criterion?: GenomicCohortCriterion; onClose: () => void }) {
  const id = useId();
  const create = useCreateCriterion();
  const update = useUpdateCriterion();
  const [form, setForm] = useState<CriterionForm>(() => (criterion ? fromDefinition(criterion.criteria_type, criterion.criteria_definition) : EMPTY_FORM));
  const [name, setName] = useState(criterion?.name ?? "");
  const [description, setDescription] = useState(criterion?.description ?? "");
  const [shared, setShared] = useState(criterion?.is_shared ?? false);
  const saving = criterion ? update : create;
  const ready = name.trim() !== "" && isComplete(form);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    const payload = { name: name.trim(), criteria_type: form.type, criteria_definition: toDefinition(form), is_shared: shared };
    const text = description.trim();
    if (criterion) update.mutate({ id: criterion.id, ...payload, description: text || null }, { onSuccess: onClose });
    else create.mutate({ ...payload, ...(text ? { description: text } : {}) }, { onSuccess: onClose });
  };

  return (
    <Modal open onClose={onClose} title={criterion ? "Edit criterion" : "New criterion"} size="lg" footer={
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form={id} className="btn btn-primary" disabled={!ready || saving.isPending}>{saving.isPending ? "Saving" : "Save criterion"}</button>
      </>
    }>
      <form id={id} onSubmit={submit}>
        <fieldset className="form-group">
          <legend className="form-label">What it looks for</legend>
          <div className="choice-grid">
            {CRITERIA_TYPES.map((t) => (
              <button key={t.value} type="button" className="choice" aria-pressed={form.type === t.value} onClick={() => setForm((f) => ({ ...f, type: t.value }))}>
                <strong>{t.label}</strong><span>{t.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <TypeFields id={id} form={form} set={(next) => setForm((f) => ({ ...f, ...next }))} />
        <label className="form-check"><input type="checkbox" checked={form.exclude} onChange={(e) => setForm((f) => ({ ...f, exclude: e.target.checked }))} /> Leave these patients out instead of including them</label>
        {isComplete(form) && <p className="form-helper mb-3">{describeCriterion(form)}.</p>}
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-name`}>Name</label>
          <input id={`${id}-name`} className="form-input" maxLength={255} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-description`}>Description (optional)</label>
          <textarea id={`${id}-description`} className="form-input form-textarea" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <label className="form-check"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> Share with everyone in this workspace</label>
        {saving.isError && <p className="form-error" role="alert">{apiErrorMessage(saving.error, "The criterion was not saved. Try again.")}</p>}
      </form>
    </Modal>
  );
}
