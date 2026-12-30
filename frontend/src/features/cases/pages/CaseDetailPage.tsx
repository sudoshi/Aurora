import { useCallback, useState } from "react";
import { isAxiosError } from "axios";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useSetPageTitle } from "@/components/layout/pageTitle";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { AbbyDecisionDraft } from "@/features/abby-ai/components/AbbyDecisionDraft";
import { DecisionCapture } from "@/features/collaboration/components/DecisionCapture";
import { useDecisions } from "@/features/collaboration/hooks/useDecisions";
import { apiErrorMessage } from "@/lib/api-error";
import { CaseAnnotationPanel } from "../components/CaseAnnotationPanel";
import { CaseDiscussionThread } from "../components/CaseDiscussionThread";
import { CaseForm } from "../components/CaseForm";
import { CaseTeamPanel } from "../components/CaseTeamPanel";
import { useCase, useUpdateCaseWithMeta } from "../hooks/useCases";
import { useIsObserver } from "../hooks/useIsObserver";
import type { ClinicalCase } from "../types/case";
import { CaseHeader } from "./caseDetail/CaseHeader";
import { CaseOverviewTab } from "./caseDetail/CaseOverviewTab";
import { DocumentsTab } from "./caseDetail/DocumentsTab";

const TABS = ["overview", "discussion", "decisions", "documents", "annotations", "team"] as const;
type Tab = (typeof TABS)[number];
const LABELS: Record<Tab, string> = { overview: "Overview", discussion: "Discussion", decisions: "Decisions", documents: "Documents", annotations: "Annotations", team: "Team" };

function CaseDecisions({ clinicalCase }: { clinicalCase: ClinicalCase }) {
  const decisions = useDecisions({ case_id: clinicalCase.id, per_page: 100 });
  const isObserver = useIsObserver(clinicalCase);
  return (
    <div className="stack">
      {decisions.isLoading && <div className="skeleton" style={{ height: 160 }} />}
      {decisions.isError && <QueryErrorState message="Unable to load decisions. Please try again." onRetry={() => decisions.refetch()} isRetrying={decisions.isFetching} />}
      {decisions.data && <DecisionCapture caseId={clinicalCase.id} decisions={decisions.data.data} agendaSessions={clinicalCase.agenda_sessions} templateSlug={clinicalCase.template?.slug} observing={isObserver} />}
      <AbbyDecisionDraft caseId={clinicalCase.id} />
    </div>
  );
}

function tabCount(tab: Tab, c: ClinicalCase): number | undefined {
  switch (tab) {
    case "discussion": return c.discussions_count ?? c.discussions?.length;
    case "decisions": return c.decisions_count ?? c.decisions?.length;
    case "documents": return c.documents_count ?? c.documents?.length;
    case "annotations": return c.annotations_count ?? c.annotations?.length;
    case "team": return c.team_members?.length;
    default: return undefined;
  }
}

export default function CaseDetailPage() {
  const { id } = useParams();
  const caseId = Number(id) || 0;
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState(false);
  const query = useCase(caseId);
  const update = useUpdateCaseWithMeta();
  const record = query.data;
  useSetPageTitle(record?.title);
  const edit = useCallback(() => setEditing(true), []);
  const { reset } = update;
  // Stable, because the dialog takes focus again whenever its onClose changes.
  const closeEdit = useCallback(() => { setEditing(false); reset(); }, [reset]);

  const requested = params.get("tab") as Tab;
  const tab = TABS.includes(requested) ? requested : "overview";
  const select = (next: Tab) => {
    const updated = new URLSearchParams(params);
    if (next === "overview") updated.delete("tab"); else updated.set("tab", next);
    setParams(updated, { replace: true });
  };

  if (query.isLoading) return <div role="status" className="stack" aria-label="Loading case"><div className="skeleton skeleton-heading" /><div className="skeleton" style={{ height: 40 }} /><div className="skeleton" style={{ height: 260 }} /></div>;
  if (!record) {
    const missing = caseId === 0 || (isAxiosError(query.error) && [403, 404].includes(query.error.response?.status ?? 0));
    return missing ? (
      <div className="empty-state">
        <h1 className="empty-title">Case not found</h1>
        <p className="empty-message">It may have been archived, or you may not be on its team.</p>
        <Link className="btn btn-secondary btn-sm" to="/cases">All cases</Link>
      </div>
    ) : <QueryErrorState message="Unable to load this case. Please try again." onRetry={() => query.refetch()} isRetrying={query.isFetching} />;
  }

  return (
    <div className="stack">
      <CaseHeader clinicalCase={record} onEdit={edit} />
      <div className="tab-bar" role="tablist" aria-label="Case">
        {TABS.map((t) => {
          const count = tabCount(t, record);
          return (
            <button key={t} type="button" role="tab" id={`case-tab-${t}`} aria-selected={tab === t} aria-controls="case-panel" className="tab-item" onClick={() => select(t)}>
              {LABELS[t]}{count ? <span className="tab-count">{count}</span> : null}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id="case-panel" aria-labelledby={`case-tab-${tab}`}>
        {tab === "overview" && <CaseOverviewTab clinicalCase={record} onEdit={edit} />}
        {tab === "discussion" && <CaseDiscussionThread caseId={caseId} />}
        {tab === "decisions" && <CaseDecisions clinicalCase={record} />}
        {tab === "documents" && <DocumentsTab caseId={caseId} createdBy={record.created_by} />}
        {tab === "annotations" && <CaseAnnotationPanel caseId={caseId} />}
        {tab === "team" && <CaseTeamPanel caseId={caseId} createdBy={record.created_by} teamMembers={record.team_members ?? []} />}
      </div>
      {editing && (
        <CaseForm clinicalCase={record} isPending={update.isPending} onClose={closeEdit}
          error={update.isError ? apiErrorMessage(update.error, "Unable to save the case. Please try again.") : null}
          onSubmit={(data) => update.mutate({ id: caseId, data }, { onSuccess: closeEdit })} />
      )}
    </div>
  );
}
