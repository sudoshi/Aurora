import { useState } from "react";
import { Lock } from "lucide-react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useAcmgCatalog, useClassifications, useDeleteCriterion } from "../hooks/useClassification";
import { CLASSIFICATION_LABEL, CLASSIFICATION_TONE, type VariantClassification } from "../types";
import { AcmgPointsBar } from "./AcmgPointsBar";
import { AddCriterionForm } from "./AddCriterionForm";
import { ClassificationCriteriaList } from "./ClassificationCriteriaList";
import { ConfirmClassificationDialog } from "./ConfirmClassificationDialog";
import { EvidenceForm } from "./EvidenceForm";

function History({ items, shownId, onShow }: { items: VariantClassification[]; shownId: number; onShow: (id: number) => void }) {
  return (
    <section aria-label="Classification history">
      <h4 className="subhead">History</h4>
      <ul className="rows">
        {items.map((c) => {
          const call = c.final_classification ?? c.computed_classification;
          return (
            <li key={c.id}>
              <button type="button" className="row" aria-pressed={c.id === shownId} onClick={() => onShow(c.id)}>
                <span className="row-main">
                  <span className={`call ${CLASSIFICATION_TONE[call]}`}>{CLASSIFICATION_LABEL[call]}</span>
                  <span className="row-meta">
                    {c.computed_points} points{c.created_at ? `, started ${formatDate(c.created_at)}` : ""}
                  </span>
                </span>
                {c.id === shownId && <span className="row-meta">Shown</span>}
                <StateBadge value={c.status === "confirmed" ? "confirmed" : "draft"} label={c.status === "confirmed" ? "Signed off" : "Draft"} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface VariantClassificationPanelProps {
  genomicVariantId: number;
  /** Protein change offered as evidence for a new classification. */
  proteinChange?: string;
}

export function VariantClassificationPanel({ genomicVariantId, proteinChange }: VariantClassificationPanelProps) {
  const { data: classifications, isLoading, isError, isFetching, refetch } = useClassifications(genomicVariantId);
  const { data: catalog, isError: catalogError, refetch: refetchCatalog } = useAcmgCatalog();
  const remove = useDeleteCriterion();
  const [shownId, setShownId] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [signing, setSigning] = useState(false);

  if (isLoading) return <div className="skeleton skeleton-card" role="status" aria-label="Loading classifications" />;
  if (isError || !classifications) {
    return <QueryErrorState compact message="Unable to load the saved classifications." onRetry={() => void refetch()} isRetrying={isFetching} />;
  }

  const show = (id: number) => { setShownId(id); setStarting(false); remove.reset(); };

  if (classifications.length === 0 || starting) {
    return (
      <div>
        <p className="row-meta mb-3">{starting ? "The earlier classifications stay in the history." : "No ACMG classification yet. Enter the evidence you have, and the criteria it supports are applied."}</p>
        <EvidenceForm genomicVariantId={genomicVariantId} proteinChange={proteinChange} onCreated={(c) => show(c.id)} onCancel={starting ? () => setStarting(false) : undefined} />
      </div>
    );
  }

  const shown = classifications.find((c) => c.id === shownId) ?? classifications[0];
  const signedOff = shown.status === "confirmed";
  const criteria = shown.criteria ?? [];

  return (
    <div className="stack">
      <AcmgPointsBar classification={shown.computed_classification} points={shown.computed_points} />

      {signedOff && shown.final_classification && (
        <div className="notice">
          <Lock size={15} aria-hidden="true" />
          <div>
            <p><strong>Signed off as {CLASSIFICATION_LABEL[shown.final_classification]}</strong> on {formatDateTime(shown.confirmed_at)}. It can no longer change.</p>
            {shown.override_reason && <p>Reason for the different call: {shown.override_reason}</p>}
          </div>
        </div>
      )}

      <section aria-label="Applied criteria">
        <h4 className="subhead">Applied criteria</h4>
        <ClassificationCriteriaList criteria={criteria} catalog={catalog} removing={remove.isPending} onRemove={signedOff ? undefined : (id) => remove.mutate(id)} />
        {remove.isError && <p className="form-error" role="alert">{apiErrorMessage(remove.error, "The criterion was not removed. Try again.")}</p>}
      </section>

      {!signedOff && catalog && <AddCriterionForm key={shown.id} classificationId={shown.id} catalog={catalog} applied={criteria.map((c) => c.code)} />}
      {!signedOff && catalogError && <QueryErrorState compact message="Unable to load the ACMG criteria." onRetry={() => void refetchCatalog()} />}

      <div className="page-actions">
        {!signedOff && <button type="button" className="btn btn-primary btn-sm" onClick={() => setSigning(true)}>Sign off</button>}
        <button type="button" className={`btn btn-sm ${signedOff ? "btn-secondary" : "btn-ghost"}`} onClick={() => setStarting(true)}>Start a new classification</button>
      </div>

      {classifications.length > 1 && <History items={classifications} shownId={shown.id} onShow={show} />}
      {signing && <ConfirmClassificationDialog classification={shown} onClose={() => setSigning(false)} />}
    </div>
  );
}
