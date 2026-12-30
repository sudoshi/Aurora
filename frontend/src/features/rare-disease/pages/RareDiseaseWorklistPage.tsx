import { useState } from "react";
import { Link } from "react-router-dom";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { Pager } from "@/features/genomics/components/Pager";
import { formatDate } from "@/lib/dates";
import { patientIdentifier, patientName } from "@/lib/patientLabel";
import { CreateOdysseyDialog } from "../components/CreateOdysseyDialog";
import { useOdysseyWorklist } from "../hooks/useRareDisease";
import { ODYSSEY_LABELS, ODYSSEY_STATES, PROGRESS_LABELS, type OdysseyStatus } from "../types";

export default function RareDiseaseWorklistPage() {
  const [status, setStatus] = useState<OdysseyStatus | "">("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const { data, isLoading, isError, isFetching, refetch } = useOdysseyWorklist({ ...(status ? { status } : {}), page });
  const odysseys = data?.data ?? [];

  return (
    <div className="stack">
      <header className="page-header">
        <div>
          <h1 className="page-title">Rare disease</h1>
          <p className="page-subtitle">Diagnostic odysseys: patients still without a diagnosis, from referral to an answer.</p>
        </div>
        <div className="page-actions"><button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>New odyssey</button></div>
      </header>

      <div className="toolbar filter-bar neo-surface">
        <select className="form-input form-select" aria-label="Filter by stage" value={status} onChange={(e) => { setStatus(e.target.value as OdysseyStatus | ""); setPage(1); }}>
          <option value="">Any stage</option>
          {ODYSSEY_STATES.map((s) => <option key={s} value={s}>{ODYSSEY_LABELS[s]}</option>)}
        </select>
      </div>

      {isLoading ? <div className="skeleton skeleton-card" role="status" aria-label="Loading odysseys" />
        : isError ? <QueryErrorState message="Unable to load rare-disease odysseys. Please try again." onRetry={() => void refetch()} isRetrying={isFetching} />
        : odysseys.length === 0 ? (
          <div className="empty-state">
            <p className="empty-title">{status ? `No odyssey is at ${ODYSSEY_LABELS[status].toLowerCase()}` : "No odysseys yet"}</p>
            <p className="empty-message">An odyssey records a patient's phenotype in HPO terms, follows testing and review, and can be compared with cases elsewhere through Matchmaker Exchange.</p>
          </div>
        ) : (
          <div className="panel panel-flush">
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Diagnostic odysseys">
              <table className="data-table">
                <thead><tr><th scope="col">Odyssey</th><th scope="col">Patient</th><th scope="col">Stage</th><th scope="col">Outcome</th><th scope="col" className="right">Phenotypes</th><th scope="col">Updated</th></tr></thead>
                <tbody>
                  {odysseys.map((o) => (
                    <tr key={o.id}>
                      <td className="strong"><Link className="link" to={`/odysseys/${o.id}`}>{o.title}</Link></td>
                      <td>{o.patient && o.patient.id === o.patient_id ? (
                        <>
                          <Link className="link" aria-describedby={`odyssey-patient-${o.id}`} to={`/profiles/${o.patient_id}`}>{patientName(o.patient)}</Link>
                          <span id={`odyssey-patient-${o.id}`} className="row-meta mono">{patientIdentifier(o.patient)}</span>
                        </>
                      ) : <Link className="link" to={`/profiles/${o.patient_id}`}>{patientIdentifier({ id: o.patient_id })}</Link>}</td>
                      <td><StateBadge value={o.status} label={ODYSSEY_LABELS[o.status]} /></td>
                      <td>{PROGRESS_LABELS[o.progress_status]}</td>
                      <td className="right num">{o.phenotype_features_count ?? 0}</td>
                      <td>{formatDate(o.updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={data?.meta?.page ?? page} lastPage={data?.meta?.last_page ?? 1} total={data?.meta?.total ?? 0} noun="odysseys" onChange={setPage} />
          </div>
        )}
      <CreateOdysseyDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
