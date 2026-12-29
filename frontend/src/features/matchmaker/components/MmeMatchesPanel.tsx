import axios from "axios";
import { useMmeMatches, useRunMmeSearch } from "../hooks/useMatchmaker";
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
  const { data: matches, isLoading } = useMmeMatches(odysseyId);
  const search = useRunMmeSearch(odysseyId);
  const searchError = search.isError ? formatMmeSearchError(search.error) : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <button
          type="button"
          disabled={syntheticBeta || search.isPending}
          title={
            syntheticBeta
              ? "Remote Matchmaker Exchange peers are not connected in this synthetic beta"
              : undefined
          }
          onClick={() => {
            if (syntheticBeta) return;
            search.mutate();
          }}
          className="rounded-md border border-[var(--surface-elevated)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Search Matchmaker Exchange
        </button>
      </div>

      {syntheticBeta && (
        <div
          role="note"
          className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
        >
          Remote Matchmaker Exchange peer submission is disabled in this synthetic beta because no external peer nodes are connected. Local odyssey records and HPO phenotypes remain operational.
        </div>
      )}

      {searchError && (
        <div
          role="alert"
          className={
            searchError.isOptInRequired
              ? "rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
              : "rounded-md border border-[#F0607A]/30 bg-[#F0607A]/10 px-3 py-2 text-xs text-[#F0607A]"
          }
        >
          {searchError.isOptInRequired && (
            <strong className="mr-1 font-semibold">Opt-in required:</strong>
          )}
          {searchError.message}
        </div>
      )}

      {isLoading && (
        <p className="text-sm text-[var(--text-muted)]">Loading matches…</p>
      )}

      {!isLoading && (matches ?? []).length === 0 && (
        <p className="text-sm text-[var(--text-muted)]">No matchmaker matches yet.</p>
      )}

      {!isLoading && (matches ?? []).length > 0 && (
        <section className="space-y-2">
          {(matches ?? []).map((m) => (
            <div
              key={m.id}
              className="rounded-lg border border-[var(--surface-elevated)] bg-[var(--surface-raised)] p-3"
            >
              <div className="flex items-center gap-2">
                <span className="text-sm text-[var(--text-primary)]">
                  {m.matched_label ?? "External case"}
                </span>
                <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 text-xs font-medium text-[var(--accent)]">
                  {Math.round(m.score * 100)}%
                </span>
                <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 text-xs text-[var(--text-muted)]">
                  {m.status}
                </span>
              </div>
              {m.matched_contact_href && m.matched_contact_name && (
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Contact:{" "}
                  <a
                    href={m.matched_contact_href}
                    className="text-[var(--teal)] hover:underline"
                  >
                    {m.matched_contact_name}
                  </a>
                </p>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
