import { TabBar } from "@/components/ui/Tabs";
import { useCallback, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { FollowUpItem } from "@/features/collaboration/components/FollowUpList";
import { DecisionDialog, DecisionRows, type DecisionRow } from "@/features/collaboration/components/DecisionReview";
import { useDecisions } from "@/features/collaboration/hooks/useDecisions";
import { DECISION_STATUSES, DECISION_TYPES, DECISION_URGENCIES } from "@/features/collaboration/options";
import type { DecisionStatus, DecisionType } from "@/features/collaboration/types/decision";
import { useWorkspaceOverview } from "@/features/workspace/api";
import { humanize } from "@/lib/dates";

type View = "all" | "mine" | "follow-ups";
function FollowUps() {
  const decisions = useDecisions({ per_page: 100 });
  const [notice, setNotice] = useState<{ message: string | null; error?: string }>({ message: null });
  const [showDone, setShowDone] = useState(false);
  const items = (decisions.data?.data ?? [])
    .flatMap((d) => (d.follow_ups ?? []).map((followUp) => ({ followUp, decision: d })))
    .filter(({ followUp }) => showDone || followUp.status === "pending" || followUp.status === "in_progress")
    .sort((a, b) => (a.followUp.due_date ?? "9999").localeCompare(b.followUp.due_date ?? "9999"));
  return (
    <div className="stack" style={{ gap: 12 }}>
      <label className="form-check section-note"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />Show completed and cancelled</label>
      {notice.message && <p className="section-note" role="status">{notice.message}</p>}
      {notice.error && <p className="form-error" role="alert">{notice.error}</p>}
      {decisions.isLoading && <div className="skeleton" style={{ height: 160 }} />}
      {decisions.isError && <QueryErrorState message="Unable to load follow-up. Please try again." onRetry={() => decisions.refetch()} isRetrying={decisions.isFetching} />}
      {decisions.data && items.length === 0 && <p className="section-note">Nothing is waiting. Tasks added to a decision appear here.</p>}
      {items.length > 0 && (
        <div className="panel" style={{ paddingBlock: 4 }}><ul className="rows">
          {items.map(({ followUp, decision }) => (
            <li key={followUp.id}><FollowUpItem followUp={followUp} report={(message, error) => setNotice({ message, error })} source={{ to: `/decisions?view=follow-ups&open=${decision.id}`, label: decision.clinical_case?.title ?? "Open decision" }} /></li>
          ))}
        </ul></div>
      )}
    </div>
  );
}

export default function DecisionDashboardPage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get("view");
  const view: View = requested === "mine" || requested === "follow-ups" ? requested : "all";
  const change = useCallback((updates: Record<string, string | null>) => setParams((current) => {
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(updates)) { if (value) next.set(key, value); else next.delete(key); }
    return next;
  }, { replace: true }), [setParams]);
  const close = useCallback(() => change({ open: null }), [change]);
  const openDecision = (id: number) => change({ open: String(id) });

  const status = params.get("status") as DecisionStatus | null;
  const type = params.get("type") as DecisionType | null;
  const urgency = params.get("urgency");
  const overview = useWorkspaceOverview();
  const decisions = useDecisions({
    ...(status && { status }), ...(type && { decision_type: type }), ...(urgency && { urgency }),
    page: Number(params.get("page")) || 1, per_page: 20,
  }, view === "all");
  const filtered = Boolean(status || type || urgency);
  const page = decisions.isPlaceholderData ? undefined : decisions.data;
  const waiting = overview.data?.votes_needed ?? [];
  const waitingTotal = overview.data?.counts.needs_my_vote ?? 0;
  const openId = Number(params.get("open")) || 0;

  const views: { value: View; label: string; count?: number }[] = [
    { value: "all", label: "All decisions" },
    { value: "mine", label: "Awaiting your vote", count: overview.data?.counts.needs_my_vote },
    { value: "follow-ups", label: "Follow-up", count: overview.data?.counts.open_follow_ups },
  ];
  const select = (key: string, label: string, all: string, value: string | null, options: string[]) => (
    <select className="form-input form-select" aria-label={label} value={value ?? ""} onChange={(e) => change({ [key]: e.target.value || null, page: null })}>
      <option value="">{all}</option>
      {options.map((o) => <option key={o} value={o}>{humanize(o)}</option>)}
    </select>
  );

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Decisions</h1>
          <p className="page-subtitle">What each team recommended, how it voted, and the work that followed. Propose a new decision from its case or session.</p>
        </div>
      </header>
      <TabBar<View>
        label="Decisions" panelId="decisions-panel" activeTab={view}
        tabs={views.map(({ value, label, count }) => ({ id: value, label, count }))}
        onTabChange={(next) => change({ view: next === "all" ? null : next, page: null })}
      />
      <div className="stack" role="tabpanel" id="decisions-panel" aria-labelledby={`decisions-panel-tab-${view}`} tabIndex={0}>
      {view === "all" && (
        <>
          <div className="toolbar neo-surface case-filters">
            {select("status", "Status", "Any status", status, DECISION_STATUSES)}
            {select("type", "Type", "All types", type, DECISION_TYPES)}
            {select("urgency", "Urgency", "Any urgency", urgency, DECISION_URGENCIES)}
            {filtered && <button type="button" className="btn btn-ghost btn-sm" onClick={() => change({ status: null, type: null, urgency: null, page: null })}>Clear filters</button>}
            <span className="toolbar-end" role="status">{page ? `${page.total} ${page.total === 1 ? "decision" : "decisions"}` : ""}</span>
          </div>
          {(decisions.isLoading || decisions.isPlaceholderData) && <div className="skeleton" style={{ height: 280 }} />}
          {decisions.isError && <QueryErrorState message="Unable to load decisions. Please try again." onRetry={() => decisions.refetch()} isRetrying={decisions.isFetching} />}
          {page?.data.length === 0 && <div className="empty-state"><h2 className="empty-title">{filtered ? "No decision matches" : "No decisions yet"}</h2><p className="empty-message">{filtered ? "Remove a filter to see more." : "Open a case and propose one."}</p></div>}
          {page && page.data.length > 0 && <DecisionRows rows={page.data} onOpen={openDecision} />}
          {page && page.last_page > 1 && (
            <nav className="pagination" aria-label="Pages">
              <button type="button" className="btn btn-secondary btn-sm" disabled={page.current_page <= 1} onClick={() => change({ page: String(page.current_page - 1) })}>Previous</button>
              <span>Page {page.current_page} of {page.last_page}</span>
              <button type="button" className="btn btn-secondary btn-sm" disabled={page.current_page >= page.last_page} onClick={() => change({ page: String(page.current_page + 1) })}>Next</button>
            </nav>
          )}
        </>
      )}
      {view === "mine" && (
        <>
          {overview.isLoading && <div className="skeleton" style={{ height: 160 }} />}
          {overview.isError && <QueryErrorState message="Unable to load the decisions awaiting you. Please try again." onRetry={() => overview.refetch()} isRetrying={overview.isFetching} />}
          {overview.data && waiting.length === 0 && <p className="section-note">No open recommendation needs your vote.</p>}
          {waiting.length > 0 && <DecisionRows rows={waiting as DecisionRow[]} onOpen={openDecision} />}
          {waitingTotal > waiting.length && <p className="section-note">Showing the newest {waiting.length} of {waitingTotal}.</p>}
        </>
      )}
      {view === "follow-ups" && <FollowUps />}
      </div>
      {openId > 0 && <DecisionDialog key={openId} id={openId} onClose={close} />}
    </div>
  );
}
