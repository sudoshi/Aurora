import { TabBar } from "@/components/ui/Tabs";
import { useCallback, useState } from "react";
import { isAxiosError } from "axios";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { PatientIdentity } from "@/components/ui/PatientIdentity";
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
  const mismatched = decisions.data?.data.some((d) => d.case_id !== clinicalCase.id ||
    (d.patient_id !== undefined && d.patient_id !== clinicalCase.patient_id));
  return (
    <div className="stack">
      {decisions.isLoading && <div className="skeleton" style={{ height: 160 }} />}
      {decisions.isError && <QueryErrorState message="Unable to load decisions. Please try again." onRetry={() => decisions.refetch()} isRetrying={decisions.isFetching} />}
      {mismatched && <QueryErrorState message="The decision list does not match this case and patient. Reload before reviewing." onRetry={() => decisions.refetch()} isRetrying={decisions.isFetching} />}
      {decisions.data && !decisions.isError && !mismatched && <DecisionCapture caseId={clinicalCase.id} decisions={decisions.data.data} agendaSessions={clinicalCase.agenda_sessions} templateSlug={clinicalCase.template?.slug} observing={isObserver} />}
      {!mismatched && <AbbyDecisionDraft caseId={clinicalCase.id} />}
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
  const record = query.isError ? undefined : query.data;
  const edit = useCallback(() => setEditing(true), []);
  const { reset } = update;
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
      {record.patient && <PatientIdentity variant="case" patient={record.patient} />}
      <TabBar
        label="Case" panelId="case-panel" activeTab={tab} onTabChange={select}
        tabs={TABS.map((id) => ({ id, label: LABELS[id], count: tabCount(id, record) || undefined }))}
      />
      <div role="tabpanel" id="case-panel" aria-labelledby={`case-panel-tab-${tab}`} tabIndex={0}>
        {tab === "overview" && <CaseOverviewTab clinicalCase={record} onEdit={edit} />}
        {tab === "discussion" && <CaseDiscussionThread caseId={caseId} />}
        {tab === "decisions" && <CaseDecisions key={`${record.id}-${record.patient_id}`} clinicalCase={record} />}
        {tab === "documents" && <DocumentsTab key={`${record.id}-${record.patient_id}`} record={record} />}
        {tab === "annotations" && <CaseAnnotationPanel caseId={caseId} />}
        {tab === "team" && <CaseTeamPanel key={`${record.id}-${record.patient_id}`} record={record} teamMembers={record.team_members ?? []} />}
      </div>
      {editing && (
        <CaseForm clinicalCase={record} isPending={update.isPending} onClose={closeEdit}
          error={update.isError ? apiErrorMessage(update.error, "Unable to save the case. Please try again.") : null}
          onSubmit={(data) => update.mutate({ id: caseId, data }, { onSuccess: closeEdit })} />
      )}
    </div>
  );
}
