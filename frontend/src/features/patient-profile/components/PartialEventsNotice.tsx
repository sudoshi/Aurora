import type { ClinicalDomain } from "../types/profile";
import { DOMAIN_LABELS, type DomainPageStatus } from "../hooks/usePatientEventPages";

interface PartialEventsNoticeProps {
  contextLabel: string;
  domains: readonly ClinicalDomain[];
  domainStatus: Record<ClinicalDomain, DomainPageStatus>;
  onLoadDomain: (domain: ClinicalDomain) => void;
  onLoadDomains: (domains: readonly ClinicalDomain[]) => void;
}

const plural = (domain: ClinicalDomain) => DOMAIN_LABELS[domain].plural.toLowerCase();

/** Says when a view shows only the newest records, and loads the rest. */
export function PartialEventsNotice({ contextLabel, domains, domainStatus, onLoadDomain, onLoadDomains }: PartialEventsNoticeProps) {
  const statuses = domains.map((d) => domainStatus[d]);
  const partial = statuses.filter((s) => s.isPartial);
  const failed = statuses.filter((s) => s.error);
  if (partial.length === 0 && failed.length === 0) return null;

  const loaded = statuses.reduce((sum, s) => sum + s.loaded, 0);
  const total = statuses.reduce((sum, s) => sum + s.total, 0);
  const loadable = partial.filter((s) => s.canLoadMore).map((s) => s.domain);
  const loading = statuses.some((s) => s.isLoading);

  return (
    <div className="stack-tight">
      {partial.length > 0 && (
        <div role="status" className="notice notice-warning">
          <span className="row-main">
            <strong>Partial history loaded for {contextLabel}.</strong> These are the newest {loaded.toLocaleString()} of {total.toLocaleString()} records. Counts and trends cover only what is loaded.
          </span>
          {loadable.length > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" disabled={loading} onClick={() => (loadable.length === 1 ? onLoadDomain(loadable[0]) : onLoadDomains(loadable))}>
              {loading ? "Loading" : loadable.length === 1 ? `Load older ${plural(loadable[0])}` : "Load older records"}
            </button>
          )}
        </div>
      )}
      {failed.map((s) => (
        <div key={s.domain} role="alert" className="notice notice-critical">
          <span className="row-main">{s.error}</span>
          {s.canLoadMore && <button type="button" className="btn btn-secondary btn-sm" disabled={s.isLoading} onClick={() => onLoadDomain(s.domain)}>Retry {plural(s.domain)}</button>}
        </div>
      ))}
    </div>
  );
}
