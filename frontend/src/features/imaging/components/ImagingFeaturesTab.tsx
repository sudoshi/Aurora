import { useState } from "react";
import { Link } from "react-router-dom";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { humanize } from "@/lib/dates";
import { useImagingFeatures, useImagingStats } from "../hooks/useImaging";
import { usePatientLabels } from "@/features/workspace/usePatientLabels";
import { FEATURE_TYPE_NAMES, plural } from "../lib/labels";
import { FeatureTable } from "./FeatureTable";

/** Findings made by software across every study. */
export function ImagingFeaturesTab() {
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const stats = useImagingStats();
  const recorded = Object.keys(stats.data?.features_by_type ?? {});
  const types = recorded.length > 0 ? recorded : Object.keys(FEATURE_TYPE_NAMES);
  const nameOf = usePatientLabels("family");
  const { data, isLoading, isError, isFetching, refetch } = useImagingFeatures({ feature_type: type || undefined, per_page: 50, page });

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="panel imaging-filter-bar">
        <div className="toolbar">
          <select className="form-input form-select" aria-label="Feature type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">All feature types</option>
            {types.map((t) => <option key={t} value={t}>{FEATURE_TYPE_NAMES[t] ?? humanize(t)}</option>)}
          </select>
          <span className="toolbar-end" role="status">{data ? plural(data.total, "feature") : ""}</span>
        </div>
      </div>
      {isLoading && <div role="status" className="skeleton skeleton-card" aria-label="Loading features" />}
      {isError && <QueryErrorState message="Unable to load the imaging features." onRetry={() => refetch()} isRetrying={isFetching} />}
      {data?.data.length === 0 && (
        <div className="empty-state">
          <h2 className="empty-title">{type ? "No feature of this type" : "No AI features yet"}</h2>
          <p className="empty-message">Open a study that has measurements and choose Extract features. What the AI service finds is listed here, marked for review.</p>
          <Link className="btn btn-secondary btn-sm" to="/imaging">Choose a study</Link>
        </div>
      )}
      {data && data.data.length > 0 && <FeatureTable features={data.data} nameOf={nameOf} />}
      {data && data.last_page > 1 && (
        <div className="pagination">
          <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {data.current_page} of {data.last_page}</span>
          <button type="button" className="btn btn-secondary btn-sm" disabled={page >= data.last_page} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
