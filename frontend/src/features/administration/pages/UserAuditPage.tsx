import { Fragment } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { formatDateTime } from "@/lib/dates";
import type { AuditFilters } from "../api/adminApi";
import { AUDIT_ACTIONS, actionLabel, featureLabel } from "../auditLabels";
import { Pager } from "../components/Pager";
import { useUsers } from "../hooks/useAdminUsers";
import { useAuditLog, useAuditSummary } from "../hooks/useUserAudit";

const PER_PAGE = 50;
const FILTER_KEYS = ["user", "action", "feature", "from", "to"] as const;

export default function UserAuditPage() {
  const [params, setParams] = useSearchParams();
  const value = (key: string) => params.get(key) ?? "";
  const page = Number(params.get("page")) || 1;
  const filters: AuditFilters = {
    user_id: Number(value("user")) || undefined,
    action: value("action") || undefined,
    feature: value("feature") || undefined,
    date_from: value("from") || undefined,
    date_to: value("to") || undefined,
    page,
    per_page: PER_PAGE,
  };
  const { data, isLoading, isError, isFetching, refetch } = useAuditLog(filters);
  const { data: summary } = useAuditSummary();
  const { data: people } = useUsers({ per_page: 100, sort_by: "name", sort_dir: "asc" });
  const filtered = FILTER_KEYS.some((key) => params.has(key));
  const entries = data?.data ?? [];

  function set(key: string, next: string) {
    const updated = new URLSearchParams(params);
    if (next) updated.set(key, next);
    else updated.delete(key);
    if (key !== "page") updated.delete("page");
    setParams(updated, { replace: key !== "page" });
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Audit log</h1>
          <p className="page-subtitle">Sign-ins, password changes and every request that reads or changes a patient record.</p>
        </div>
      </header>

      <div className="split audit-workspace">
        <div className="stack">
          <div className="panel admin-filter-bar" style={{ marginBottom: 0 }}>
            <div className="toolbar">
              <select aria-label="Person" className="form-input form-select filter-select" value={value("user")} onChange={(event) => set("user", event.target.value)}>
                <option value="">Everyone</option>
                {people?.data.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
              <select aria-label="Action" className="form-input form-select filter-select" value={value("action")} onChange={(event) => set("action", event.target.value)}>
                <option value="">All actions</option>
                {Object.entries(AUDIT_ACTIONS).map(([action, label]) => <option key={action} value={action}>{label}</option>)}
              </select>
              <label className="date-filter">From<input type="date" className="form-input" value={value("from")} onChange={(event) => set("from", event.target.value)} /></label>
              <label className="date-filter">To<input type="date" className="form-input" value={value("to")} onChange={(event) => set("to", event.target.value)} /></label>
              {filters.feature && <button type="button" className="filter-chip" aria-pressed="true" onClick={() => set("feature", "")}>{featureLabel(filters.feature)}</button>}
              {filtered && <Button variant="ghost" size="sm" onClick={() => setParams({})}>Clear filters</Button>}
            </div>
          </div>

          {isError ? <QueryErrorState message="The audit log did not load." onRetry={() => void refetch()} isRetrying={isFetching} /> : (
            <div className="panel panel-flush">
              <div className="table-wrap" tabIndex={0} role="region" aria-label="Audit log">
                <table className="data-table">
                  <thead><tr><th>Time</th><th>Person</th><th>Action</th><th>Area</th><th>Address</th></tr></thead>
                  <tbody>
                    {isLoading && <tr><td colSpan={5}><div className="skeleton skeleton-text" /></td></tr>}
                    {data && entries.length === 0 && <tr><td colSpan={5} className="table-empty">{filtered ? "No event matches these filters." : "Nothing has been recorded yet."}</td></tr>}
                    {entries.map((entry) => (
                      <tr key={entry.id}>
                        <td>{formatDateTime(entry.occurred_at)}</td>
                        <td>{entry.user_id ? <button type="button" className="link audit-link" onClick={() => set("user", String(entry.user_id))}>{entry.user_name ?? "Deleted account"}</button> : "Not signed in"}</td>
                        <td>{actionLabel(entry.action)}{entry.metadata?.path && (
                          <span className="row-meta mono audit-path">
                            {entry.metadata.method} {entry.metadata.path.split(/(?<=\/)/).map((part, index) => (
                              <Fragment key={index}>{part}<wbr /></Fragment>
                            ))}
                          </span>
                        )}</td>
                        <td>{entry.feature && <button type="button" className="link audit-link" onClick={() => set("feature", entry.feature ?? "")}>{featureLabel(entry.feature)}</button>}</td>
                        <td className="mono">{entry.ip_address}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data && <Pager page={data.meta.current_page} lastPage={data.meta.last_page} total={data.meta.total} noun="events" onChange={(next) => set("page", String(next))} />}
            </div>
          )}
        </div>

        <aside className="stack">
          <div className="figures admin-figures">
            <div className="figure"><span className="figure-value">{summary?.logins_today ?? "–"}</span><span className="figure-label">Sign-ins today</span></div>
            <div className="figure"><span className="figure-value">{summary?.active_users_week ?? "–"}</span><span className="figure-label">People active this week</span></div>
          </div>
          <section className="panel">
            <h2 className="section-title">Most used features</h2>
            <p className="section-note">Last 7 days, counted once per person per hour</p>
            {summary?.top_features.length === 0 && <p className="section-note" style={{ marginTop: 10 }}>No use recorded yet.</p>}
            <ul className="rows">
              {summary?.top_features.map(({ feature, count }) => (
                <li key={feature} className="row"><button type="button" className="link row-main audit-link" onClick={() => set("feature", feature)}>{featureLabel(feature)}</button><span className="num">{count}</span></li>
              ))}
            </ul>
          </section>
          <section className="panel">
            <h2 className="section-title">Latest sign-ins</h2>
            {summary?.recent_logins.length === 0 && <p className="section-note">No sign-ins recorded.</p>}
            <ul className="rows">
              {summary?.recent_logins.map(({ id, user_name, occurred_at }) => (
                <li key={id} className="row"><span className="row-main">{user_name ?? "Deleted account"}<span className="row-meta">{formatDateTime(occurred_at)}</span></span></li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
