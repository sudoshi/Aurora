import { useState, useEffect } from "react";
import axios from "axios";
import {
  Dna,
  Loader2,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Search,
  ShieldAlert,
  Database,
  ChevronLeft,
  ChevronRight,
  Filter,
} from "lucide-react";
import {
  useClinVarStatus,
  useClinVarSearch,
  useSyncClinVar,
} from "../hooks/useGenomics";
import type { ClinVarVariant } from "../types";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import { useAuthStore } from "@/stores/authStore";
import { QueryErrorState } from "@/components/ui/QueryErrorState";

const SIG_BADGE: Record<string, string> = {
  pathogenic: "bg-[#F0607A]/15 text-[#F0607A]",
  "likely pathogenic": "bg-orange-400/15 text-orange-400",
  benign: "bg-[#2DD4BF]/15 text-[#2DD4BF]",
  "likely benign": "bg-[#2DD4BF]/10 text-[#2DD4BF]/80",
  "uncertain significance": "bg-amber-400/15 text-amber-400",
};

function sigBadgeClass(sig: string | null): string {
  if (!sig) return "bg-[#1C1C48] text-[var(--text-muted)]";
  const key = sig.toLowerCase();
  for (const [k, v] of Object.entries(SIG_BADGE)) {
    if (key.includes(k)) return v;
  }
  return "bg-[#1C1C48] text-[#B4BAC8]";
}

function formatDate(iso: string | null): string {
  if (!iso) return "\u2014";
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function ClinVarPanel({ initialGene }: { initialGene?: string }) {
  const syntheticBeta = isSyntheticBeta();
  const isAdmin = useAuthStore((s) => s.isAdmin)();
  const canTriggerSync = !syntheticBeta && isAdmin;
  const [gene, setGene] = useState(initialGene ?? "");
  const [sig, setSig] = useState("");
  const [pathogenicOnly, setPathogenicOnly] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [page, setPage] = useState(1);
  const [alreadyQueuedNotice, setAlreadyQueuedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialGene) {
      setGene(initialGene);
      setPage(1);
    }
  }, [initialGene]);

  const {
    data: status,
    isLoading: statusLoading,
    isError: statusError,
    isFetching: statusFetching,
    refetch: refetchStatus,
  } = useClinVarStatus();
  const syncMutation = useSyncClinVar();
  const syncStatus = status?.sync_status ?? null;
  const isSyncActive = syncStatus === "queued" || syncStatus === "running";
  const latestSync = status?.syncs?.[0] ?? null;
  const currentBuild = status?.last_sync_build ?? "GRCh38";

  const activeParams = {
    q: searchQ || undefined,
    gene: gene || undefined,
    significance: sig || undefined,
    pathogenic_only: pathogenicOnly || undefined,
    page,
    per_page: 50,
  };
  const hasFilters = !!(searchQ || gene || sig || pathogenicOnly);

  const {
    data: results,
    isLoading: searching,
    isError: searchError,
    isFetching: searchFetching,
    refetch: refetchSearch,
  } = useClinVarSearch(
    hasFilters ? activeParams : undefined,
  );

  async function handleSync() {
    if (!canTriggerSync || isSyncActive) return;
    setAlreadyQueuedNotice(null);
    try {
      await syncMutation.mutateAsync();
      void refetchStatus();
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        const msg =
          typeof err.response?.data?.message === "string"
            ? err.response.data.message
            : "ClinVar sync is already queued or running.";
        setAlreadyQueuedNotice(msg);
        void refetchStatus();
      }
    }
  }

  const syncErrorStatus = axios.isAxiosError(syncMutation.error)
    ? syncMutation.error.response?.status
    : undefined;
  const syncErrorMessage =
    syncErrorStatus === 403
      ? "Administrator or super-admin role required to queue ClinVar sync."
      : axios.isAxiosError(syncMutation.error) &&
          typeof syncMutation.error.response?.data?.message === "string"
        ? syncMutation.error.response.data.message
        : "Sync failed — check server logs";

  const isEmpty = status ? status.total_variants === 0 : false;

  return (
    <div className="space-y-4">
      {/* Status card */}
      <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center w-9 h-9 rounded-md bg-[#F0607A]/10 flex-shrink-0">
              <ShieldAlert size={18} className="text-[#F0607A]" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#E8ECF4]">ClinVar Reference Database</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                NCBI ClinVar · GRCh38 · Updated weekly
              </p>
            </div>
          </div>

          {(isAdmin || syntheticBeta) && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSync()}
                disabled={!canTriggerSync || syncMutation.isPending || isSyncActive}
                title={
                  syntheticBeta
                    ? "External ClinVar sync is disabled in this synthetic beta"
                    : "Queue full NCBI ClinVar reference sync (admin only)"
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] px-3 py-2 text-xs font-medium text-[#0A0A18] hover:bg-[#26B8A5] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {syncMutation.isPending || isSyncActive ? (
                  <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw size={12} aria-hidden="true" />
                )}
                {syncStatus === "queued"
                  ? "Sync Queued..."
                  : syncStatus === "running"
                    ? "Syncing..."
                    : "Full Sync"}
              </button>
            </div>
          )}
        </div>

        {syntheticBeta && (
          <div
            role="note"
            className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
          >
            External NCBI ClinVar sync is disabled in this synthetic beta. Existing seeded reference entries remain searchable below, and local variant file uploads stay enabled.
          </div>
        )}

        {statusLoading ? (
          <div className="mt-3 flex items-center gap-2 text-[var(--text-muted)]">
            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
            <span className="text-xs">Loading status...</span>
          </div>
        ) : statusError ? (
          <div className="mt-3">
            <QueryErrorState
              compact
              message="Unable to load ClinVar reference status."
              onRetry={() => void refetchStatus()}
              isRetrying={statusFetching}
            />
          </div>
        ) : status ? (
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                className="rounded-md border border-[#1C1C48] bg-[#16163A] px-3 py-2 text-left transition-colors hover:border-[#3A3A40]"
                onClick={() => {
                  setSearchQ("");
                  setGene("");
                  setSig("");
                  setPathogenicOnly(false);
                  setPage(1);
                }}
              >
                <p className="text-xs text-[var(--text-muted)] uppercase tracking-wider">Total Variants</p>
                <p className="text-base font-semibold font-['IBM_Plex_Mono',monospace] text-[#E8ECF4] mt-0.5">
                  {(status.total_variants ?? 0).toLocaleString()}
                </p>
              </button>
              <button
                type="button"
                className="rounded-md border border-[#1C1C48] bg-[#16163A] px-3 py-2 text-left transition-colors hover:border-[#3A3A40]"
                onClick={() => {
                  setPathogenicOnly(true);
                  setSig("");
                  setSearchQ("");
                  setGene("");
                  setPage(1);
                }}
              >
                <p className="text-xs text-[var(--text-muted)] uppercase tracking-wider">Pathogenic / LP</p>
                <p className="text-base font-semibold font-['IBM_Plex_Mono',monospace] text-[#F0607A] mt-0.5">
                  {(status.pathogenic_count ?? 0).toLocaleString()}
                </p>
              </button>
              <div className="rounded-md border border-[#1C1C48] bg-[#16163A] px-3 py-2">
                <p className="text-xs text-[var(--text-muted)] uppercase tracking-wider">Last Sync</p>
                <p className="text-sm text-[#B4BAC8] mt-0.5">
                  {formatDate(status.last_sync)}
                  {status.last_sync_papu && (
                    <span className="ml-1.5 text-[10px] text-[#B4BAC8] bg-[#1C1C48] px-1.5 py-0.5 rounded">
                      companion file only
                    </span>
                  )}
                </p>
              </div>
            </div>

            {!syntheticBeta && latestSync && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-[#1C1C48] bg-[#16163A]/60 px-3 py-2 text-xs text-[var(--text-muted)]">
                <span className="font-medium text-[#E8ECF4]">
                  Latest sync ({latestSync.genome_build || currentBuild}):
                </span>
                <span>
                  <span className="font-mono text-[#2DD4BF]">
                    {(latestSync.variants_inserted ?? 0).toLocaleString()}
                  </span>{" "}
                  inserted
                </span>
                <span>
                  <span className="font-mono text-[#E8ECF4]">
                    {(latestSync.variants_updated ?? 0).toLocaleString()}
                  </span>{" "}
                  updated
                </span>
                {typeof latestSync.variants_skipped === "number" && (
                  <span>
                    <span className="font-mono text-amber-300">
                      {latestSync.variants_skipped.toLocaleString()}
                    </span>{" "}
                    skipped
                  </span>
                )}
                {typeof latestSync.variants_retired === "number" && (
                  <span>
                    <span className="font-mono text-[#B4BAC8]">
                      {latestSync.variants_retired.toLocaleString()}
                    </span>{" "}
                    retired
                  </span>
                )}
              </div>
            )}
          </div>
        ) : null}

        {isSyncActive && (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-md border border-blue-400/25 bg-blue-400/10 px-3 py-2 text-xs text-blue-300"
          >
            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
            ClinVar sync is {syncStatus}. Status refreshes automatically until complete.
          </div>
        )}
        {!isSyncActive && syncStatus === "failed" && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-md border border-[#F0607A]/20 bg-[#F0607A]/5 px-3 py-2 text-xs text-[#F0607A]"
          >
            <AlertCircle size={12} aria-hidden="true" />
            {status?.sync_error ?? "Last ClinVar sync failed — check server logs."}
          </div>
        )}
        {!isSyncActive && syncMutation.isSuccess && (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-md border border-[#2DD4BF]/20 bg-[#2DD4BF]/5 px-3 py-2 text-xs text-[#2DD4BF]"
          >
            <CheckCircle2 size={12} aria-hidden="true" />
            {syncMutation.data?.sync_status === "queued" ||
            syncMutation.data?.status === "queued"
              ? "ClinVar sync queued in background."
              : `Sync complete — ${(syncMutation.data?.inserted ?? 0).toLocaleString()} inserted, ${(syncMutation.data?.updated ?? 0).toLocaleString()} updated`}
          </div>
        )}
        {!isSyncActive && alreadyQueuedNotice && (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-md border border-blue-400/25 bg-blue-400/10 px-3 py-2 text-xs text-blue-300"
          >
            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
            {alreadyQueuedNotice}
          </div>
        )}
        {syncMutation.isError && syncErrorStatus !== 409 && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-md border border-[#F0607A]/20 bg-[#F0607A]/5 px-3 py-2 text-xs text-[#F0607A]"
          >
            <AlertCircle size={12} aria-hidden="true" />
            {syncErrorMessage}
          </div>
        )}
      </div>

      {isEmpty ? (
        <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] flex flex-col items-center justify-center py-14 text-[var(--text-muted)]">
          <Database size={32} className="mb-3 opacity-40" aria-hidden="true" />
          <p className="text-sm font-medium text-[#B4BAC8]">No ClinVar data indexed yet</p>
          <p className="text-xs mt-1">
            {isAdmin && !syntheticBeta
              ? 'Use "Full Sync" to download and index the NCBI ClinVar reference database.'
              : "Contact an administrator to populate the NCBI ClinVar reference database."}
          </p>
        </div>
      ) : (
        <>
          {/* Search controls */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
              <Search
                size={13}
                aria-hidden="true"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                type="text"
                aria-label="Search ClinVar by gene, HGVS, disease, or RS ID"
                value={searchQ}
                onChange={(e) => {
                  setSearchQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Search gene, HGVS, disease, RS ID..."
                className="w-full pl-8 pr-3 py-2 text-sm bg-[#10102A] border border-[#1C1C48] rounded-lg text-[#E8ECF4] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[#2DD4BF]/50 focus:ring-1 focus:ring-[#2DD4BF]/30"
              />
            </div>
            <input
              type="text"
              aria-label="Filter by gene symbol"
              value={gene}
              onChange={(e) => {
                setGene(e.target.value);
                setPage(1);
              }}
              placeholder="Gene"
              className="w-28 px-3 py-2 text-sm bg-[#10102A] border border-[#1C1C48] rounded-lg text-[#E8ECF4] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[#2DD4BF]/50 focus:ring-1 focus:ring-[#2DD4BF]/30"
            />
            <select
              aria-label="Filter by clinical significance"
              value={sig}
              onChange={(e) => {
                setSig(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-sm bg-[#10102A] border border-[#1C1C48] rounded-lg text-[#B4BAC8] focus:outline-none focus:border-[#2DD4BF]/50"
            >
              <option value="">All significance</option>
              <option value="pathogenic">Pathogenic</option>
              <option value="likely pathogenic">Likely pathogenic</option>
              <option value="uncertain">Uncertain significance</option>
              <option value="benign">Benign</option>
              <option value="likely benign">Likely benign</option>
              <option value="conflicting">Conflicting</option>
            </select>
            <button
              type="button"
              aria-pressed={pathogenicOnly}
              onClick={() => {
                setPathogenicOnly(!pathogenicOnly);
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                pathogenicOnly
                  ? "bg-[#F0607A]/15 border-[#F0607A]/30 text-[#F0607A]"
                  : "bg-[#10102A] border-[#1C1C48] text-[#B4BAC8] hover:text-[#E8ECF4]"
              }`}
            >
              <ShieldAlert size={12} aria-hidden="true" />
              P/LP
            </button>
            <span className="inline-flex items-center gap-1 rounded-md border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-2.5 py-1.5 text-[11px] font-medium text-[#2DD4BF]">
              Current reference: {currentBuild}
            </span>
          </div>

          {/* Results table */}
          {!hasFilters ? (
            <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] flex flex-col items-center justify-center py-10 text-[var(--text-muted)]">
              <Filter size={22} className="mb-2 opacity-40" aria-hidden="true" />
              <p className="text-sm text-[var(--text-muted)]">
                Enter a search term or apply a filter to browse ClinVar ({currentBuild})
              </p>
            </div>
          ) : searching ? (
            <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] flex items-center justify-center gap-2 py-12 text-xs text-[var(--text-muted)]">
              <Loader2 size={20} className="animate-spin text-[#2DD4BF]" aria-label="Searching ClinVar" />
              <span>Searching ClinVar...</span>
            </div>
          ) : searchError ? (
            <QueryErrorState
              message="Unable to search ClinVar right now. Please try again."
              onRetry={() => void refetchSearch()}
              isRetrying={searchFetching}
            />
          ) : results && results.data.length === 0 ? (
            <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] flex flex-col items-center justify-center py-12 text-[var(--text-muted)]">
              <Dna size={28} className="mb-2 opacity-40" aria-hidden="true" />
              <p className="text-sm text-[var(--text-muted)]">No variants match your search</p>
            </div>
          ) : results ? (
            <div className="rounded-lg border border-[#1C1C48] bg-[#10102A]">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#1C1C48]">
                      {["Gene", "HGVS / Variant", "Significance", "Disease", "Review Status", "Build", "IDs"].map(
                        (h) => (
                          <th
                            key={h}
                            scope="col"
                            className="px-4 py-2.5 text-left text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider"
                          >
                            {h}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#16163A]">
                    {results.data.map((v: ClinVarVariant) => (
                      <tr key={v.id} className="hover:bg-[#16163A] transition-colors">
                        <td className="px-4 py-3 font-semibold text-[#E8ECF4] text-xs">
                          {v.gene_symbol ?? <span className="text-[var(--text-ghost)]">{"\u2014"}</span>}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[#B4BAC8] max-w-xs truncate">
                          {v.hgvs ??
                            ([
                              v.chromosome
                                ? v.position != null
                                  ? `${v.chromosome}:${v.position}`
                                  : v.chromosome
                                : null,
                              v.reference_allele || v.alternate_allele
                                ? `${v.reference_allele ?? "?"}>${v.alternate_allele ?? "?"}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" ") || "\u2014")}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-medium ${sigBadgeClass(v.clinical_significance)}`}
                          >
                            {v.clinical_significance ?? "\u2014"}
                          </span>
                        </td>
                        <td
                          className="px-4 py-3 text-xs text-[var(--text-muted)] max-w-[200px] truncate"
                          title={v.disease_name ?? undefined}
                        >
                          {v.disease_name ?? <span className="text-[var(--text-ghost)]">{"\u2014"}</span>}
                        </td>
                        <td className="px-4 py-3 text-[10px] text-[var(--text-muted)]">
                          {v.review_status ?? "\u2014"}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {v.genome_build?.toUpperCase() === "GRCH38" ? (
                            <span className="inline-flex items-center rounded-full border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-2 py-0.5 text-[10px] font-medium text-[#2DD4BF]">
                              {v.genome_build} (Current)
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-[#1C1C48] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                              {v.genome_build || "Unknown"}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-[10px] text-[var(--text-muted)] space-y-0.5">
                          {v.variation_id && <div>VCV{v.variation_id}</div>}
                          {v.rs_id && <div className="text-[var(--text-ghost)]">{v.rs_id}</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Pagination */}
              {results.last_page > 1 && (
                <div className="flex items-center justify-between px-4 py-3 border-t border-[#1C1C48]">
                  <p className="text-xs text-[var(--text-muted)]">
                    {(results.total ?? 0).toLocaleString()} variants -- page {results.current_page} of{" "}
                    {results.last_page}
                  </p>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Previous ClinVar page"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={results.current_page === 1}
                      className="p-1.5 rounded text-[var(--text-muted)] hover:text-[#E8ECF4] hover:bg-[#1C1C48] disabled:opacity-30 transition-colors"
                    >
                      <ChevronLeft size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next ClinVar page"
                      onClick={() => setPage((p) => Math.min(results.last_page, p + 1))}
                      disabled={results.current_page === results.last_page}
                      className="p-1.5 rounded text-[var(--text-muted)] hover:text-[#E8ECF4] hover:bg-[#1C1C48] disabled:opacity-30 transition-colors"
                    >
                      <ChevronRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
