import { useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import { useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/Badge";
import { apiErrorMessage } from "@/lib/api-error";
import { humanize } from "@/lib/dates";
import { BoardFields } from "../../components/BoardFields";
import { boardFields, toBoardValues, trimBoardValues, type BoardValues } from "../../components/boardValues";
import { useTransitionCase, useUpdateCaseWithMeta } from "../../hooks/useCases";
import type { ClinicalCase } from "../../types/case";

function StageControl({ clinicalCase, stage }: { clinicalCase: ClinicalCase; stage: string }) {
  const queryClient = useQueryClient();
  const transition = useTransitionCase();
  const [choice, setChoice] = useState("");
  const allowed = clinicalCase.allowed_transitions ?? [];
  const next = allowed.includes(choice) ? choice : allowed[0] ?? "";

  const change = () => transition.mutate({ id: clinicalCase.id, from: stage, to: next }, {
    onError: (error) => {
      // Someone else moved the case: show the message and the current stage.
      if (isAxiosError(error) && error.response?.status === 409) void queryClient.invalidateQueries({ queryKey: ["cases", clinicalCase.id] });
    },
  });

  return (
    <div style={{ marginBottom: 14 }}>
      <div className="toolbar">
        <span data-testid="case-stage-badge"><Badge variant="primary">Stage: {humanize(stage)}</Badge></span>
        {clinicalCase.can_update && next && (
          <>
            <select className="form-input form-select select-quiet" aria-label="Next stage" value={next} disabled={transition.isPending} onChange={(e) => setChoice(e.target.value)}>
              {allowed.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
            </select>
            <button type="button" className="btn btn-secondary" disabled={transition.isPending} onClick={change}>Change stage</button>
          </>
        )}
      </div>
      {transition.isError && <p className="form-error" role="alert">{apiErrorMessage(transition.error, "Unable to change the stage. Please try again.")}</p>}
    </div>
  );
}

/** Board inputs and workflow stage. Inputs are shown as entered; Aurora does not score them. */
export function CaseTemplatePanel({ clinicalCase }: { clinicalCase: ClinicalCase }) {
  const update = useUpdateCaseWithMeta();
  const [draft, setDraft] = useState<BoardValues | null>(null);
  const schema = clinicalCase.template?.data_schema ?? [];
  const stored = toBoardValues(schema, clinicalCase.structured_data);
  const fields = boardFields(schema, stored);
  if (!clinicalCase.template && !clinicalCase.state && fields.length === 0) return null;
  const warnings = update.data?.warnings ?? [];

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (draft) update.mutate({ id: clinicalCase.id, data: { structured_data: trimBoardValues(draft) } }, { onSuccess: () => setDraft(null) });
  };

  return (
    <section className="panel" aria-labelledby="board-title">
      <div className="section-head">
        <h2 className="section-title" id="board-title">{clinicalCase.template?.name ?? "Board inputs"}</h2>
        {clinicalCase.can_update && fields.length > 0 && !draft && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { update.reset(); setDraft(stored); }}>Edit inputs</button>
        )}
      </div>
      {clinicalCase.template?.description && <p className="section-note" style={{ marginBottom: 12 }}>{clinicalCase.template.description}</p>}
      {clinicalCase.state && <StageControl clinicalCase={clinicalCase} stage={clinicalCase.state} />}
      {update.isSuccess && !draft && <p className="section-note" role="status">Board inputs saved.</p>}
      {warnings.length > 0 && !draft && (
        <div className="notice notice-warning" data-testid="case-save-warnings" style={{ marginBottom: 12 }}>
          <ul>{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
        </div>
      )}
      {draft ? (
        <form onSubmit={save}>
          <BoardFields idPrefix="board" schema={schema} values={draft} onChange={setDraft} />
          {update.isError && <p className="form-error" role="alert">{apiErrorMessage(update.error, "Unable to save the board inputs. Please try again.")}</p>}
          <div className="case-composer-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setDraft(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={update.isPending}>Save inputs</button>
          </div>
        </form>
      ) : fields.length > 0 && (
        <dl className="board-values">
          {fields.map((field) => (
            <div key={field.key}>
              <dt>{field.label}</dt><dd>{stored[field.key] || <span className="section-note">Not entered</span>}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
