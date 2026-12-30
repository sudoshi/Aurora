import { useState } from "react";
import axios from "axios";
import { RefreshCw } from "lucide-react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/dates";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import { useAuthStore } from "@/stores/authStore";
import { useClinVarStatus, useSyncClinVar } from "../hooks/useGenomics";
import type { ClinVarSyncLogEntry } from "../types";
import { ActionNotice } from "./ActionNotice";

function SyncCounts({ sync, build }: { sync: ClinVarSyncLogEntry; build: string }) {
  const counts: [string, number | undefined][] = [
    ["inserted", sync.variants_inserted], ["updated", sync.variants_updated],
    ["skipped", sync.variants_skipped], ["retired", sync.variants_retired],
  ];
  return (
    <p className="row-meta flex flex-wrap gap-x-4">
      <span>Latest sync ({sync.genome_build || build}):</span>
      {counts.filter(([, n]) => typeof n === "number").map(([label, n]) => <span key={label}><span className="num">{n!.toLocaleString()}</span> {label}</span>)}
    </p>
  );
}

interface ClinVarSyncCardProps {
  onShowAll: () => void;
  onShowPathogenic: () => void;
}

/** State of the local ClinVar copy, and the administrator's control over it. */
export function ClinVarSyncCard({ onShowAll, onShowPathogenic }: ClinVarSyncCardProps) {
  const beta = isSyntheticBeta();
  const isAdmin = useAuthStore((s) => s.isAdmin)();
  const { data: status, isLoading, isError, isFetching, refetch } = useClinVarStatus();
  const sync = useSyncClinVar();
  const [alreadyQueued, setAlreadyQueued] = useState<string | null>(null);

  const state = status?.sync_status ?? null;
  const active = state === "queued" || state === "running";
  const build = status?.last_sync_build ?? "GRCh38";
  const conflict = axios.isAxiosError(sync.error) && sync.error.response?.status === 409;

  const run = () => {
    setAlreadyQueued(null);
    sync.mutate(undefined, {
      onError: (error) => {
        if (axios.isAxiosError(error) && error.response?.status === 409) {
          setAlreadyQueued(apiErrorMessage(error, "ClinVar sync is already queued or running."));
        }
      },
      onSettled: () => void refetch(),
    });
  };

  return (
    <section className="stack">
      <div className="section-head">
        <h2 className="section-title">ClinVar Reference Database</h2>
        <span className="section-note">NCBI's public archive of variant classifications, kept as a local copy ({build}).</span>
        {(isAdmin || beta) && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={run} disabled={beta || !isAdmin || sync.isPending || active}>
            <RefreshCw size={14} aria-hidden="true" /> {state === "queued" ? "Sync queued" : state === "running" ? "Syncing" : "Full sync"}
          </button>
        )}
      </div>
      {beta && (
        <p role="note" className="row-meta">
          External NCBI ClinVar sync is disabled in this synthetic beta. Entries already stored stay searchable, and variant files can still be uploaded.
        </p>
      )}
      {isLoading ? <div className="skeleton skeleton-text" />
        : isError ? <QueryErrorState compact message="Unable to load ClinVar reference status." onRetry={() => void refetch()} isRetrying={isFetching} />
        : status && (
          <>
            <div className="figures">
              <button type="button" className="figure" onClick={onShowAll}><span className="figure-value">{(status.total_variants ?? 0).toLocaleString()}</span><span className="figure-label">Entries</span></button>
              <button type="button" className="figure" onClick={onShowPathogenic}><span className="figure-value">{(status.pathogenic_count ?? 0).toLocaleString()}</span><span className="figure-label">Pathogenic or likely pathogenic</span></button>
              <div className="figure">
                <span className="figure-value">{status.last_sync ? formatDate(status.last_sync) : "Never"}</span>
                <span className="figure-label">Last sync{status.last_sync_papu && <>, <span>companion file only</span></>}</span>
              </div>
            </div>
            {!beta && status.syncs?.[0] && <SyncCounts sync={status.syncs[0]} build={build} />}
          </>
        )}
      {active && <ActionNotice result={{ tone: "done", text: `ClinVar sync is ${state}. This page updates by itself.` }} />}
      {!active && state === "failed" && <ActionNotice result={{ tone: "critical", text: status?.sync_error ?? "The last ClinVar sync failed." }} />}
      {!active && sync.isSuccess && <ActionNotice result={{ tone: "done", text: "ClinVar sync queued. It runs in the background." }} />}
      {!active && alreadyQueued && <ActionNotice result={{ tone: "done", text: alreadyQueued }} />}
      {sync.isError && !conflict && <ActionNotice result={{ tone: "critical", text: apiErrorMessage(sync.error, "The sync did not start. Try again.") }} />}
    </section>
  );
}
