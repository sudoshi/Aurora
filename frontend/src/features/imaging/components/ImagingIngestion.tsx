import { useState, type FormEvent } from "react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDateTime, humanize } from "@/lib/dates";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import { useImportLocalDicom, useIndexFromDicomweb, useIngestionRuns } from "../hooks/useImaging";
import type { ImagingIngestionRun } from "../types";

const RUN_NAMES: Record<string, string> = { dicomweb_index: "DICOMweb index", local_import: "Server folder import" };

function runDetail(run: ImagingIngestionRun): string {
  if (run.error_message) return run.error_message;
  return `${run.studies_created} new, ${run.studies_updated} updated, ${run.studies_skipped} skipped, ${run.errors_count} failed`;
}

function Runs() {
  const { data, isLoading, isError, isFetching, refetch } = useIngestionRuns();
  return (
    <section aria-labelledby="runs-title">
      <div className="section-head"><h2 className="section-title" id="runs-title">Import runs</h2></div>
      {isLoading && <div role="status" className="skeleton skeleton-card" aria-label="Loading import runs" />}
      {isError && <QueryErrorState compact message="Unable to load the import runs." onRetry={() => refetch()} isRetrying={isFetching} />}
      {data?.data.length === 0 && <p className="section-note">No import has run yet. Each one will be listed here with what it added.</p>}
      {data && data.data.length > 0 && (
        <ul className="rows panel panel-flush">
          {data.data.map((run) => (
            <li key={run.run_id} className="row">
              <span className="row-main"><span className="row-title">{RUN_NAMES[run.operation] ?? humanize(run.operation)}, run {run.run_id}</span><span className="row-meta">{formatDateTime(run.finished_at ?? run.started_at ?? run.queued_at)}: {runDetail(run)}</span></span>
              <StateBadge value={run.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Ways to bring studies in, and what each run did. */
export function ImagingIngestion({ modality }: { modality?: string }) {
  const beta = isSyntheticBeta();
  const index = useIndexFromDicomweb();
  const importLocal = useImportLocalDicom();
  const [path, setPath] = useState("");
  const [limit, setLimit] = useState("100");
  const queued = index.data ?? importLocal.data;
  const failed = index.error ?? importLocal.error;

  const submitImport = (event: FormEvent) => {
    event.preventDefault();
    if (!beta && path.trim()) importLocal.mutate({ path: path.trim() });
  };

  return (
    <div className="halves">
      <section className="panel" aria-labelledby="ingest-title">
        <div className="section-head"><h2 className="section-title" id="ingest-title">Bring in studies</h2></div>
        {beta && <p className="notice notice-info" role="note" style={{ marginBottom: 14 }}>Orthanc DICOMweb indexing and server folder imports are turned off in this synthetic beta. Studies cannot be added from an image archive.</p>}
        <div className="form-group">
          <label className="form-label" htmlFor="ingest-limit">Most studies to index</label>
          <div className="toolbar">
            <input id="ingest-limit" type="number" min={1} max={500} className="form-input" style={{ width: 100 }} value={limit} disabled={beta} onChange={(e) => setLimit(e.target.value)} />
            <button type="button" className="btn btn-secondary" disabled={beta || index.isPending} onClick={() => index.mutate({ modality, limit: Math.min(500, Math.max(1, Number(limit) || 100)) })}>{index.isPending ? "Queuing" : "Queue DICOMweb index"}</button>
          </div>
          <p className="form-helper">Reads studies from Orthanc{modality ? `, only ${modality}` : ""}.</p>
        </div>
        <form className="form-group" onSubmit={submitImport}>
          <label className="form-label" htmlFor="ingest-path">Folder on the server</label>
          <div className="toolbar">
            <input id="ingest-path" className="form-input mono" style={{ flex: "1 1 200px" }} placeholder="/data/dicom-imports/run-001" value={path} disabled={beta} onChange={(e) => setPath(e.target.value)} />
            <button type="submit" className="btn btn-secondary" disabled={beta || !path.trim() || importLocal.isPending}>{importLocal.isPending ? "Queuing" : "Queue import"}</button>
          </div>
        </form>
        {queued && <p role="status" className="notice">Run {queued.run_id} is {queued.status}.</p>}
        {failed && <p role="alert" className="notice notice-critical">{apiErrorMessage(failed, "Unable to queue the import. Please try again.")}</p>}
        <p className="form-helper">An import links each study to its patient by the DICOM patient identifier. To link a study that has none, select it in the list and use Link to patient.</p>
      </section>
      <Runs />
    </div>
  );
}
