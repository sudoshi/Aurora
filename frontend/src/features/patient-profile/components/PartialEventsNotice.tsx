import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import type { ClinicalDomain } from "../types/profile";
import {
  DOMAIN_LABELS,
  type DomainPageStatus,
} from "../hooks/usePatientEventPages";

interface PartialEventsNoticeProps {
  contextLabel: string;
  domains: readonly ClinicalDomain[];
  domainStatus: Record<ClinicalDomain, DomainPageStatus>;
  onLoadDomain: (domain: ClinicalDomain) => void;
  onLoadDomains: (domains: readonly ClinicalDomain[]) => void;
}

export function PartialEventsNotice({
  contextLabel,
  domains,
  domainStatus,
  onLoadDomain,
  onLoadDomains,
}: PartialEventsNoticeProps) {
  const partialStatuses = domains
    .map((d) => domainStatus[d])
    .filter((s) => s.isPartial);
  const errorStatuses = domains
    .map((d) => domainStatus[d])
    .filter((s) => Boolean(s.error));

  if (partialStatuses.length === 0 && errorStatuses.length === 0) {
    return null;
  }

  const totalLoaded = domains.reduce((sum, d) => sum + domainStatus[d].loaded, 0);
  const totalServer = domains.reduce((sum, d) => sum + domainStatus[d].total, 0);
  const loadableDomains = partialStatuses
    .filter((s) => s.canLoadMore)
    .map((s) => s.domain);
  const anyLoading = domains.some((d) => domainStatus[d].isLoading);

  const singleDomain = partialStatuses.length === 1 ? partialStatuses[0] : null;

  return (
    <div className="space-y-2">
      {partialStatuses.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start justify-between gap-3 flex-wrap rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 py-2.5 text-xs text-[#FCD34D]"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p>
                <strong className="font-semibold">Partial history loaded for {contextLabel}:</strong>{" "}
                showing newest {totalLoaded.toLocaleString()} of {totalServer.toLocaleString()} total records. Counts, trends, and summaries reflect loaded records only until older pages are loaded.
              </p>
              {partialStatuses.length > 1 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {partialStatuses.map((s) => (
                    <button
                      key={s.domain}
                      type="button"
                      disabled={!s.canLoadMore || s.isLoading}
                      onClick={() => onLoadDomain(s.domain)}
                      className="inline-flex items-center gap-1 rounded border border-[#F59E0B]/40 bg-[#0A0A18]/60 px-2 py-0.5 text-[11px] font-medium text-[#FCD34D] hover:bg-[#0A0A18] disabled:opacity-50 transition-colors"
                    >
                      {s.isLoading && (
                        <Loader2 size={10} className="animate-spin" aria-hidden="true" />
                      )}
                      Load older {DOMAIN_LABELS[s.domain].plural.toLowerCase()} ({s.loaded.toLocaleString()}/{s.total.toLocaleString()})
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {loadableDomains.length > 0 && (
            <button
              type="button"
              disabled={anyLoading}
              onClick={() =>
                singleDomain
                  ? onLoadDomain(singleDomain.domain)
                  : onLoadDomains(loadableDomains)
              }
              className="inline-flex items-center gap-1.5 shrink-0 rounded-md border border-[#F59E0B]/50 bg-[#F59E0B]/15 px-3 py-1.5 text-xs font-semibold text-[#FDE68A] hover:bg-[#F59E0B]/25 disabled:opacity-50 transition-colors"
            >
              {anyLoading && (
                <Loader2 size={12} className="animate-spin" aria-hidden="true" />
              )}
              {singleDomain
                ? `Load older ${DOMAIN_LABELS[singleDomain.domain].plural.toLowerCase()}`
                : "Load older events"}
            </button>
          )}
        </div>
      )}

      {errorStatuses.map((s) => (
        <div
          key={`err-${s.domain}`}
          role="alert"
          className="flex items-center justify-between gap-3 flex-wrap rounded-lg border border-[#F0607A]/35 bg-[#F0607A]/10 px-4 py-2 text-xs text-[#F0607A]"
        >
          <span>{s.error}</span>
          {s.canLoadMore && (
            <button
              type="button"
              disabled={s.isLoading}
              onClick={() => onLoadDomain(s.domain)}
              className="inline-flex items-center gap-1 rounded border border-[#F0607A]/40 px-2.5 py-1 text-xs font-medium text-[#F0607A] hover:bg-[#F0607A]/15 disabled:opacity-50 transition-colors"
            >
              <RefreshCw size={11} aria-hidden="true" />
              Retry {DOMAIN_LABELS[s.domain].plural.toLowerCase()}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
