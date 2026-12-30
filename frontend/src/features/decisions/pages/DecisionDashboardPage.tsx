import { useCallback, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { useCase } from "@/features/cases/hooks/useCases";
import { useIsObserver } from "@/features/cases/hooks/useIsObserver";
import { DecisionCard } from "@/features/collaboration/components/DecisionCard";
import { FollowUpItem } from "@/features/collaboration/components/FollowUpList";
import { useDecision, useDecisions } from "@/features/collaboration/hooks/useDecisions";
import { DECISION_STATUSES, DECISION_TYPES, DECISION_URGENCIES } from "@/features/collaboration/options";
import type { Decision, DecisionStatus, DecisionType } from "@/features/collaboration/types/decision";
import { useWorkspaceOverview } from "@/features/workspace/api";
import { formatDate, humanize } from "@/lib/dates";

type View = "all" | "mine" | "follow-ups";
type Row = Pick<Decision, "id" | "recommendation" | "decision_type" | "urgency" | "status" | "votes_summary"> & { created_at?: string; clinical_case?: { title: string } | null; follow_ups?: Decision["follow_ups"] };

function DecisionDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const decision = useDecision(id);
  // The decision itself does not name its case.
  const record = useCase(decision.data?.case_id ?? 0);
  const isObserver = useIsObserver(record.data);
  return (
    <Modal open onClose={onClose} title="Decision" size="xl">
      {decision.isLoading && <div className="skeleton" style={{ height: 220 }} />}
      {decision.isError && <QueryErrorState message="Unable to open this decision. It may belong to a case you are not on." onRetry={() => decision.refetch()} isRetrying={decision.isFetching} />}
      {decision.data && <div style={{ margin: "-18px" }}><DecisionCard decision={{ ...decision.data, clinical_case: record.data ? { id: record.data.id, title: record.data.title } : undefined }} showCase alwaysOpen observing={isObserver} /></div>}
    </Modal>
  );
}

function Rows({ rows, onOpen }: { rows: Row[]; onOpen: (id: number) => void }) {
  return (
    <ul className="rows panel panel-flush">
      {rows.map((d) => {
        const v = d.votes_summary;
        const open = (d.follow_ups ?? []).filter((f) => f.status === "pending" || f.status === "in_progress").length;
        const facts = [d.clinical_case?.title, humanize(d.decision_type), d.created_at && formatDate(d.created_at),
          v && (v.agree + v.disagree + v.abstain ? `${v.agree} agree, ${v.disagree} disagree${v.abstain ? `, ${v.abstain} abstain` : ""}` : "no votes"), open > 0 && `${open} open follow-up`];
        return (
          <li key={d.id}>
            <button type="button" className="row" onClick={() => onOpen(d.id)}>
              <span className="row-main"><span className="row-title">{d.recommendation}</span><span className="row-meta">{facts.filter(Boolean).join(" · ")}</span></span>
              {d.urgency !== "routine" && <StateBadge value={d.urgency} />}<StateBadge value={d.status} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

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
  const page = decisions.data;
  const waiting = overview.data?.votes_needed ?? [];
  const waitingTotal = overview.data?.counts.needs_my_vote ?? 0;
  const openId = Number(params.get("open")) || 0;

  const views: { value: View; label: string; count?: number }[] = [
    { value: "all", label: "All decisions" },
    { value: "mine", label: "Awaiting your vote", count: waitingTotal },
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
      <div className="tab-bar" role="tablist" aria-label="Decisions">
        {views.map((v) => (
          <button key={v.value} type="button" role="tab" className="tab-item" aria-selected={view === v.value} onClick={() => change({ view: v.value === "all" ? null : v.value, page: null })}>
            {v.label}{v.count ? <span className="tab-count">{v.count}</span> : null}
          </button>
        ))}
      </div>

      {view === "all" && (
        <>
          <div className="toolbar">
            {select("status", "Status", "Any status", status, DECISION_STATUSES)}
            {select("type", "Type", "All types", type, DECISION_TYPES)}
            {select("urgency", "Urgency", "Any urgency", urgency, DECISION_URGENCIES)}
            {filtered && <button type="button" className="btn btn-ghost btn-sm" onClick={() => change({ status: null, type: null, urgency: null, page: null })}>Clear filters</button>}
            <span className="toolbar-end" role="status">{page ? `${page.total} ${page.total === 1 ? "decision" : "decisions"}` : ""}</span>
          </div>
          {decisions.isLoading && <div className="skeleton" style={{ height: 280 }} />}
          {decisions.isError && <QueryErrorState message="Unable to load decisions. Please try again." onRetry={() => decisions.refetch()} isRetrying={decisions.isFetching} />}
          {page?.data.length === 0 && <div className="empty-state"><h2 className="empty-title">{filtered ? "No decision matches" : "No decisions yet"}</h2><p className="empty-message">{filtered ? "Remove a filter to see more." : "Open a case and propose one."}</p></div>}
          {page && page.data.length > 0 && <Rows rows={page.data} onOpen={openDecision} />}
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
          {waiting.length > 0 && <Rows rows={waiting as Row[]} onOpen={openDecision} />}
          {waitingTotal > waiting.length && <p className="section-note">Showing the newest {waiting.length} of {waitingTotal}.</p>}
        </>
      )}
      {view === "follow-ups" && <FollowUps />}
      {openId > 0 && <DecisionDialog id={openId} onClose={close} />}
    </div>
  );
}
