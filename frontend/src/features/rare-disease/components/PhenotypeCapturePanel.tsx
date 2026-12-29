import { useState } from "react";
import { Trash2 } from "lucide-react";
import { HpoAutocomplete } from "./HpoAutocomplete";
import { useAddPhenotype, useDeletePhenotype, usePhenotypes } from "../hooks/useRareDisease";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import type { HpoTerm } from "../types";

interface PhenotypeCapturePanelProps {
  odysseyId: number;
}

function extractSafeErrorMessage(error: unknown, fallback: string): string {
  const err = error as {
    response?: { status?: number; data?: { message?: string } };
  };
  const status = err?.response?.status;
  const serverMsg = err?.response?.data?.message;
  if (
    typeof serverMsg === "string" &&
    serverMsg.trim().length > 0 &&
    (status === 403 || status === 409 || status === 422)
  ) {
    return serverMsg.trim();
  }
  return fallback;
}

export function PhenotypeCapturePanel({ odysseyId }: PhenotypeCapturePanelProps) {
  const {
    data: features,
    isLoading,
    isError: listError,
    isFetching,
    refetch,
  } = usePhenotypes(odysseyId);
  const add = useAddPhenotype(odysseyId);
  const remove = useDeletePhenotype(odysseyId);

  const [selected, setSelected] = useState<HpoTerm | null>(null);
  const [excluded, setExcluded] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  function submit() {
    if (!selected) return;
    setActionError(null);
    add.mutate(
      { hpo_id: selected.id, hpo_label: selected.label, excluded },
      {
        onSuccess: () => {
          setSelected(null);
          setExcluded(false);
          setActionError(null);
        },
        onError: (err) => {
          setActionError(
            extractSafeErrorMessage(
              err,
              "Unable to add phenotype. Please try again.",
            ),
          );
        },
      },
    );
  }

  function handleRemove(phenotypeId: number) {
    setActionError(null);
    remove.mutate(phenotypeId, {
      onError: (err) => {
        setActionError(
          extractSafeErrorMessage(
            err,
            "Unable to remove phenotype. Please try again.",
          ),
        );
      },
    });
  }

  return (
    <section className="rounded-lg border border-[var(--surface-elevated)] bg-[var(--surface-raised)] p-4">
      <h3 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">Phenotype (HPO)</h3>

      <div className="mb-2">
        <HpoAutocomplete
          onSelect={(term) => {
            setSelected(term);
            setActionError(null);
          }}
        />
      </div>

      {selected && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-md bg-[var(--surface-elevated)] px-3 py-2">
          <span className="text-sm text-[var(--text-primary)]">
            {selected.label} <span className="font-mono text-xs text-[var(--text-muted)]">{selected.id}</span>
          </span>
          <label className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
            <input type="checkbox" checked={excluded} onChange={(e) => setExcluded(e.target.checked)} />
            Explicitly absent
          </label>
          <button
            type="button"
            onClick={submit}
            disabled={add.isPending}
            className="ml-auto rounded-md bg-[var(--accent)] px-3 py-1 text-sm text-black disabled:opacity-50"
          >
            {add.isPending ? "Adding…" : "Add phenotype"}
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="mb-3 rounded-md border border-[var(--critical)]/35 bg-[var(--critical)]/10 px-3 py-2 text-xs text-[var(--critical)]"
        >
          {actionError}
        </div>
      )}

      {isLoading && <p className="text-sm text-[var(--text-muted)]">Loading…</p>}
      {!isLoading && listError && (
        <QueryErrorState
          compact
          message="Unable to load recorded phenotypes."
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      )}
      {!isLoading && !listError && (features?.length ?? 0) === 0 && (
        <p className="text-sm text-[var(--text-muted)]">No phenotypes recorded yet.</p>
      )}

      {!listError && (
        <ul className="divide-y divide-[var(--surface-elevated)]">
          {features?.map((f) => (
            <li key={f.id} className="flex items-center gap-2 py-2">
              <span className="text-sm text-[var(--text-primary)]">{f.hpo_label}</span>
              <span className="font-mono text-xs text-[var(--text-muted)]">{f.hpo_id}</span>
              {f.excluded && (
                <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 text-xs text-[var(--accent)]">Absent</span>
              )}
              {f.severity_hpo_id && (
                <span className="font-mono text-xs text-[var(--text-muted)]">sev:{f.severity_hpo_id}</span>
              )}
              <button
                type="button"
                aria-label={`Remove ${f.hpo_label}`}
                disabled={remove.isPending}
                onClick={() => handleRemove(f.id)}
                className="ml-auto text-[var(--text-muted)] hover:text-[var(--primary)] disabled:opacity-50"
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
