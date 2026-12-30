import { toast } from "@/components/ui/Toast";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/dates";
import { patientLabel } from "@/lib/patientLabel";
import { useRestoreCase } from "../hooks/useCases";
import type { ClinicalCase } from "../types/case";

/** Archived cases cannot be opened, so each row offers the one thing that can be done with it. */
export function ArchivedCases({ cases }: { cases: ClinicalCase[] }) {
  const restore = useRestoreCase();
  return (
    <>
      <p className="section-note">An archived case keeps everything filed in it. Restore it to open it again; it comes back as active.</p>
      <ul className="rows panel panel-flush" aria-label="Archived cases">
        {cases.map((c) => (
          <li key={c.id} className="row">
            <span className="row-main">
              <span className="row-title">{c.title}</span>
              <span className="row-meta" id={`archived-case-${c.id}`}>{[c.patient && c.patient.id === c.patient_id && patientLabel(c.patient), c.closed_at && `archived ${formatDate(c.closed_at)}`].filter(Boolean).join(", ")}</span>
            </span>
            {c.can_restore
              ? <button type="button" className="btn btn-secondary btn-sm" aria-label={`Restore ${c.title}`} aria-describedby={`archived-case-${c.id}`} disabled={restore.isPending} onClick={() => restore.mutate(c.id, { onSuccess: () => toast.success(`${c.title} is active again`) })}>Restore</button>
              : <span className="row-meta">Only the person who opened it or an administrator can restore it</span>}
          </li>
        ))}
      </ul>
      {restore.isError && <p className="form-error" role="alert">{apiErrorMessage(restore.error, "The case was not restored. Try again.")}</p>}
    </>
  );
}
