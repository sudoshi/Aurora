import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/dates";
import { useAuthStore } from "@/stores/authStore";
import { useDeleteCriterion, useGenomicCriteria } from "../hooks/useGenomics";
import type { GenomicCohortCriterion } from "../types";
import { CRITERIA_TYPES, describeCriterion, fromDefinition } from "../utils/criteria";
import { CriterionDialog } from "./CriterionDialog";

/** Saved molecular definitions: who belongs in a cohort by what their tumor or germline shows. */
export function GenomicCriteriaPanel() {
  const { data: criteria, isLoading, isError, isFetching, refetch } = useGenomicCriteria();
  const remove = useDeleteCriterion();
  const [editing, setEditing] = useState<GenomicCohortCriterion | "new" | null>(null);
  const [target, setTarget] = useState<GenomicCohortCriterion | null>(null);

  const userId = useAuthStore((s) => s.user?.id);
  const isAdmin = useAuthStore((s) => s.isAdmin());

  const open = (criterion: GenomicCohortCriterion) => { remove.reset(); setTarget(criterion); };

  return (
    <section>
      <div className="section-head">
        <h2 className="section-title">Cohort criteria</h2>
        <span className="section-note">Molecular definitions kept for selecting patients.</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing("new")}>New criterion</button>
      </div>
      {isError ? <QueryErrorState message="Unable to load the cohort criteria." onRetry={() => void refetch()} isRetrying={isFetching} />
        : isLoading ? <div className="skeleton skeleton-card" role="status" aria-label="Loading criteria" />
        : !criteria?.length ? (
          <div className="empty-state">
            <p className="empty-title">No criteria saved</p>
            <p className="empty-message">Define a cohort by gene variant, mutational burden, microsatellite status, fusion, pathogenicity or regimen, and keep it here to use again.</p>
          </div>
        ) : (
          <div className="panel panel-flush">
            <ul className="rows">
              {criteria.map((c) => (
                <li key={c.id} className="row flex-wrap">
                  <span className="row-main">
                    <span className="row-title">{c.name}</span>
                    <span>{describeCriterion(fromDefinition(c.criteria_type, c.criteria_definition))}</span>
                    {c.description && <span className="row-meta">{c.description}</span>}
                    <span className="row-meta">{CRITERIA_TYPES.find((t) => t.value === c.criteria_type)?.label ?? c.criteria_type}, saved {formatDate(c.created_at)}</span>
                  </span>
                  {c.is_shared && <span className="badge">Shared</span>}
                  {(isAdmin || c.created_by === userId) && <>
                  <button type="button" className="btn btn-ghost btn-sm" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}>Edit</button>
                  <button type="button" className="btn btn-ghost btn-sm" aria-label={`Delete ${c.name}`} onClick={() => open(c)}>Delete</button>
                  </>}
                </li>
              ))}
            </ul>
          </div>
        )}
      {editing && <CriterionDialog criterion={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
      <Modal open={target !== null} onClose={() => setTarget(null)} title="Delete criterion" size="sm" footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => setTarget(null)}>Cancel</button>
          <button type="button" className="btn btn-danger" disabled={remove.isPending} onClick={() => target && remove.mutate(target.id, { onSuccess: () => setTarget(null) })}>{remove.isPending ? "Deleting" : "Delete"}</button>
        </>
      }>
        <p>Delete <strong>{target?.name}</strong>? Patient records are not affected.</p>
        {remove.isError && <p className="form-error" role="alert">{apiErrorMessage(remove.error, "The criterion was not deleted. Try again.")}</p>}
      </Modal>
    </section>
  );
}
