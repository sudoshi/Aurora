import axios from "axios";
import { useMmeMatches, useRunMmeSearch } from "../hooks/useMatchmaker";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { isSyntheticBeta } from "@/lib/syntheticBeta";

function formatMmeSearchError(error: unknown): { isOptInRequired: boolean; message: string } {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const data = error.response?.data as { message?: string; error?: string } | undefined;
    const serverMessage =
      typeof data?.message === "string" && data.message.trim()
        ? data.message.trim()
        : typeof data?.error === "string" && data.error.trim()
          ? data.error.trim()
          : null;
    if (status === 403) {
      return {
        isOptInRequired: true,
        message:
          serverMessage ??
          "Matchmaker Exchange opt-in is required before searching external peers for this odyssey.",
      };
    }
    return {
      isOptInRequired: false,
      message: serverMessage ?? error.message ?? "Matchmaker Exchange search failed.",
    };
  }
  return {
    isOptInRequired: false,
    message:
      error instanceof Error && error.message
        ? error.message
        : "Matchmaker Exchange search failed.",
  };
}

interface MmeMatchesPanelProps {
  odysseyId: number;
}

export function MmeMatchesPanel({ odysseyId }: MmeMatchesPanelProps) {
  const syntheticBeta = isSyntheticBeta();
  const { data: matches, isLoading, isError, isFetching, refetch } = useMmeMatches(odysseyId);
  const search = useRunMmeSearch(odysseyId);
  const searchError = search.isError ? formatMmeSearchError(search.error) : null;

  return (
    <div className="stack-tight">
      <div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={syntheticBeta || search.isPending}
          title={syntheticBeta ? "Remote Matchmaker Exchange peers are not connected in this synthetic beta" : undefined}
          onClick={() => search.mutate()}
        >
          {search.isPending ? "Searching" : "Search Matchmaker Exchange"}
        </button>
      </div>
      {syntheticBeta && (
        <div role="note" className="notice">
          Remote Matchmaker Exchange peer submission is disabled in this synthetic beta because no external peer nodes are connected. Local odyssey records and HPO phenotypes remain operational.
        </div>
      )}
      {searchError && (
        <div role="alert" className={`notice ${searchError.isOptInRequired ? "notice-warning" : "notice-critical"}`}>
          <span>{searchError.isOptInRequired && <strong>Opt-in required: </strong>}{searchError.message}</span>
        </div>
      )}
      {isLoading && <div className="skeleton" role="status" aria-label="Loading matches" style={{ height: 44 }} />}
      {isError && <QueryErrorState compact message="Unable to load earlier matches." onRetry={() => void refetch()} isRetrying={isFetching} />}
      {matches?.length === 0 && <p className="section-note">No matchmaker matches yet.</p>}
      {matches && matches.length > 0 && (
        <ul className="rows">
          {matches.map((m) => (
            <li key={m.id} className="row mme-match">
              <span className="row-main">
                <span className="row-title">{m.matched_label ?? "External case"}</span>
                {m.matched_contact_href && m.matched_contact_name && (
                  <span className="row-meta">Contact: <a className="link" href={m.matched_contact_href}>{m.matched_contact_name}</a></span>
                )}
              </span>
              <span className="mme-score"><span className="num">{Math.round(m.score * 100)}%</span><span className="row-meta">Match score</span></span>
              <StateBadge value={m.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
