import { useState } from "react";
import { Link } from "react-router-dom";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { Pager } from "@/features/genomics/components/Pager";
import { usePatientLabels } from "@/features/workspace/usePatientLabels";
import { formatDate, humanize } from "@/lib/dates";
import { AlertBasis, AlertChange } from "../components/AlertChange";
import { ResolveAlertDialog } from "../components/ResolveAlertDialog";
import { useKbAlertWorklist } from "../hooks/useReanalysis";
import { alertGene, type KbAlertResolution, type KbAlertSeverity, type KbAlertStatus, type KbChangeAlert } from "../types";

const STATUSES: { value: KbAlertStatus | "all"; label: string }[] = [
  { value: "new", label: "New" }, { value: "acknowledged", label: "Acknowledged" }, { value: "dismissed", label: "Dismissed" }, { value: "all", label: "All" },
];

export default function KbAlertWorklistPage() {
  const [status, setStatus] = useState<KbAlertStatus | "all">("new");
  const [severity, setSeverity] = useState<KbAlertSeverity | "">("");
  const [page, setPage] = useState(1);
  const [resolving, setResolving] = useState<{ alert: KbChangeAlert; resolution: KbAlertResolution } | null>(null);
  const nameOf = usePatientLabels();
  const { data, isLoading, isError, isFetching, refetch } = useKbAlertWorklist({
    ...(status === "all" ? {} : { status }), ...(severity ? { severity } : {}), page,
  });
  const alerts = data?.data ?? [];

  return (
    <div className="stack">
      <header className="page-header">
        <div>
          <h1 className="page-title">Reanalysis alerts</h1>
          <p className="page-subtitle">Variants whose classification in ClinVar or ClinGen has changed since the patient was last reviewed.</p>
        </div>
      </header>

      <div className="toolbar filter-bar neo-surface">
        <div className="segmented" role="group" aria-label="Alert status">
          {STATUSES.map((s) => <button key={s.value} type="button" aria-pressed={status === s.value} onClick={() => { setStatus(s.value); setPage(1); }}>{s.label}</button>)}
        </div>
        <select className="form-input form-select" aria-label="Filter alerts by priority" value={severity} onChange={(e) => { setSeverity(e.target.value as KbAlertSeverity | ""); setPage(1); }}>
          <option value="">Any priority</option><option value="high">High</option><option value="medium">Medium</option>
        </select>
      </div>

      {isLoading ? <div className="skeleton skeleton-card" role="status" aria-label="Loading alerts" />
        : isError ? <QueryErrorState message="Unable to load reanalysis alerts. Please try again." onRetry={() => void refetch()} isRetrying={isFetching} />
        : alerts.length === 0 ? (
          <div className="empty-state">
            <p className="empty-title">{status === "new" ? "No reanalysis alerts are waiting" : "No reanalysis alerts match"}</p>
            <p className="empty-message">
              Aurora compares tracked variants with ClinVar on the 8th of each month and with ClinGen on the 9th. To track a variant, open it in <Link className="link" to="/genomics">Genomics</Link> and resolve its identifiers.
            </p>
          </div>
        ) : (
          <div className="panel panel-flush">
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Reanalysis alerts">
              <table className="data-table">
                <thead><tr><th scope="col">Patient</th><th scope="col">Gene</th><th scope="col">Change</th><th scope="col">Source</th><th scope="col">Priority</th><th scope="col">Status</th><th scope="col">Raised</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {alerts.map((a) => (
                    <tr key={a.id} className={`alert-row is-${a.severity}`}>
                      <td><Link className="link" to={`/profiles/${a.patient_id}`}>{nameOf(a.patient_id)}</Link></td>
                      <td><span className="gene">{alertGene(a)}</span></td>
                      <td><AlertChange alert={a} /><AlertBasis alert={a} /></td>
                      <td>{a.source === "clingen_gdv" ? "ClinGen" : "ClinVar"}</td>
                      <td><StateBadge value={a.severity} /></td>
                      <td>{humanize(a.status)}{a.resolution_note && <span className="row-meta">{a.resolution_note}</span>}</td>
                      <td>{formatDate(a.created_at)}</td>
                      <td className="right">
                        {a.status === "new" && (
                          <div className="pager-buttons">
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setResolving({ alert: a, resolution: "acknowledged" })}>Acknowledge</button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setResolving({ alert: a, resolution: "dismissed" })}>Dismiss</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={data?.meta?.page ?? page} lastPage={data?.meta?.last_page ?? 1} total={data?.meta?.total ?? 0} noun="alerts" onChange={setPage} />
          </div>
        )}
      {resolving && <ResolveAlertDialog {...resolving} onClose={() => setResolving(null)} />}
    </div>
  );
}
