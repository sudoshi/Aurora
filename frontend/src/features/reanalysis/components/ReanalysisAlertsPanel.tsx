import { useState } from "react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { usePatientKbAlerts } from "../hooks/useReanalysis";
import { alertGene, type KbAlertResolution, type KbChangeAlert } from "../types";
import { AlertBasis, AlertChange } from "./AlertChange";
import { ResolveAlertDialog } from "./ResolveAlertDialog";

/** Open reanalysis alerts of one patient. */
export function ReanalysisAlertsPanel({ patientId }: { patientId: number }) {
  const { data: alerts, isLoading, isError, isFetching, refetch } = usePatientKbAlerts(patientId);
  const [resolving, setResolving] = useState<{ alert: KbChangeAlert; resolution: KbAlertResolution } | null>(null);

  if (isLoading) return <div className="skeleton skeleton-text" role="status" aria-label="Loading reanalysis alerts" />;
  if (isError) return <QueryErrorState compact message="Unable to load reanalysis alerts." onRetry={() => void refetch()} isRetrying={isFetching} />;

  const open = (alerts ?? []).filter((a) => a.status === "new");
  const closed = (alerts?.length ?? 0) - open.length;

  return (
    <>
      {open.length === 0 ? (
        <p className="row-meta">No reanalysis alerts{closed > 0 ? ` are open. ${closed} ${closed === 1 ? "was" : "were"} resolved earlier` : " for this patient"}.</p>
      ) : (
        <ul className="rows panel panel-flush">
          {open.map((a) => (
            <li key={a.id} className={`row flex-wrap alert-row is-${a.severity}`}>
              <span className="row-main">
                <span className="call-change"><span className="gene">{alertGene(a)}</span><AlertChange alert={a} /><StateBadge value={a.severity} label={a.severity === "high" ? "High priority" : "Medium priority"} /></span>
                <AlertBasis alert={a} />
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setResolving({ alert: a, resolution: "acknowledged" })}>Acknowledge</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setResolving({ alert: a, resolution: "dismissed" })}>Dismiss</button>
            </li>
          ))}
        </ul>
      )}
      {resolving && <ResolveAlertDialog {...resolving} onClose={() => setResolving(null)} />}
    </>
  );
}
