import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { toast } from "@/components/ui/Toast";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/dates";
import { useAuthStore } from "@/stores/authStore";
import { useCreateImagingCriterion, useDeleteImagingCriterion, useImagingCriteria } from "../hooks/useImaging";
import type { ImagingCohortCriterion } from "../types";
import { CRITERION_TYPE_NAMES, describeCriterion } from "../lib/criteria";
import { CriterionJsonForm } from "./CriterionJsonForm";
import { ImagingCriteriaPanel } from "./ImagingCriteriaPanel";

export function ImagingCriteriaTab() {
  const userId = useAuthStore((s) => s.user?.id);
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const criteria = useImagingCriteria();
  const create = useCreateImagingCriterion();
  const remove = useDeleteImagingCriterion();
  const [mode, setMode] = useState<"builder" | "json">("builder");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [shared, setShared] = useState(false);
  const [nameMissing, setNameMissing] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [removing, setRemoving] = useState<ImagingCohortCriterion | null>(null);

  const save = (type: string, definition: Record<string, unknown>, fallbackName = "") => {
    const finalName = name.trim() || fallbackName;
    setNameMissing(!finalName);
    if (!finalName) return;
    create.mutate({ name: finalName.slice(0, 255), criteria_type: type, criteria_definition: definition, description: description.trim() || undefined, is_shared: shared }, {
      onSuccess: () => { toast.success("Criterion saved."); setName(""); setDescription(""); setShared(false); setFormKey((k) => k + 1); },
    });
  };

  return (
    <div className="split">
      <section aria-labelledby="new-criterion" className="panel">
        <div className="section-head">
          <h2 className="section-title" id="new-criterion">New criterion</h2>
          <div className="segmented section-action" role="group" aria-label="How to define it">
            <button type="button" aria-pressed={mode === "builder"} onClick={() => setMode("builder")}>Builder</button>
            <button type="button" aria-pressed={mode === "json"} onClick={() => setMode("json")}>JSON</button>
          </div>
        </div>
        <div className="form-grid">
          <div className="form-group"><label className="form-label" htmlFor="criterion-name">Name</label><input id="criterion-name" maxLength={255} className="form-input" placeholder={mode === "builder" ? "Uses the wording below if empty" : ""} value={name} onChange={(e) => { setName(e.target.value); setNameMissing(false); }} />{nameMissing && <p role="alert" className="form-error">Give the criterion a name.</p>}</div>
          <div className="form-group"><label className="form-label" htmlFor="criterion-description">Description</label><input id="criterion-description" maxLength={1000} className="form-input" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        </div>
        <label className="form-check form-group"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />Share with everyone in this workspace</label>
        {mode === "builder"
          ? <ImagingCriteriaPanel key={formKey} pending={create.isPending} onAdd={(criterion) => save(criterion.type, { ...criterion }, criterion.label)} />
          : <CriterionJsonForm key={formKey} pending={create.isPending} onSave={(type, definition) => save(type, definition)} />}
        {create.isError && <p role="alert" className="form-error">{apiErrorMessage(create.error, "Unable to save the criterion. Please try again.")}</p>}
      </section>

      <section aria-labelledby="saved-criteria">
        <div className="section-head"><h2 className="section-title" id="saved-criteria">Saved criteria</h2></div>
        {criteria.isLoading && <div role="status" className="skeleton skeleton-card" aria-label="Loading criteria" />}
        {criteria.isError && <QueryErrorState compact message="Unable to load the saved criteria." onRetry={() => criteria.refetch()} isRetrying={criteria.isFetching} />}
        {criteria.data?.length === 0 && <p className="section-note">None yet. A saved criterion describes patients by their imaging, to reuse when you define a group.</p>}
        {criteria.data && criteria.data.length > 0 && (
          <ul className="rows panel panel-flush">
            {criteria.data.map((c) => (
              <li key={c.id} className="row">
                <span className="row-main">
                  <span className="row-title">{c.name}</span>
                  <span className="row-meta">{CRITERION_TYPE_NAMES[c.criteria_type] ?? c.criteria_type}{describeCriterion(c) !== c.name && `: ${describeCriterion(c)}`}</span>
                  {c.description && <span className="row-meta">{c.description}</span>}
                  <span className="row-meta">{formatDate(c.created_at)}, {c.is_shared ? "shared" : "not shared"}</span>
                </span>
                {(isAdmin || c.created_by === userId) && <button type="button" className="btn btn-ghost btn-sm" aria-label={`Delete ${c.name}`} onClick={() => setRemoving(c)}>Delete</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
      <Modal open={removing !== null} onClose={() => setRemoving(null)} title="Delete this criterion?" size="sm" footer={<>
        <button type="button" className="btn btn-ghost" onClick={() => setRemoving(null)}>Keep it</button>
        <button type="button" className="btn btn-danger" disabled={remove.isPending} onClick={() => removing && remove.mutate(removing.id, { onSuccess: () => { toast.success("Criterion deleted."); setRemoving(null); }, onError: (e) => toast.error(apiErrorMessage(e, "Unable to delete the criterion.")) })}>Delete criterion</button>
      </>}><p>{removing?.name}. This cannot be undone.</p></Modal>
    </div>
  );
}
