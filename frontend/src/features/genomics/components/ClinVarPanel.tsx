import { useState } from "react";
import { Search } from "lucide-react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useAuthStore } from "@/stores/authStore";
import { useClinVarSearch, useClinVarStatus } from "../hooks/useGenomics";
import type { ClinVarVariant, PaginatedResponse } from "../types";
import { formatLocus } from "../utils/variantClassification";
import { Call } from "./Call";
import { ClinVarSyncCard } from "./ClinVarSyncCard";
import { Pager } from "./Pager";

interface Filters {
  text: string;
  gene: string;
  significance: string;
  pathogenicOnly: boolean;
}

const NO_FILTERS: Filters = { text: "", gene: "", significance: "", pathogenicOnly: false };
const SIGNIFICANCE = [
  ["", "Any classification"], ["pathogenic", "Pathogenic"], ["likely pathogenic", "Likely pathogenic"], ["uncertain", "Uncertain significance"],
  ["benign", "Benign"], ["likely benign", "Likely benign"], ["conflicting", "Conflicting"],
];

function Results({ page, onPage }: { page: PaginatedResponse<ClinVarVariant>; onPage: (page: number) => void }) {
  return (
    <div className="panel panel-flush">
      <div className="table-wrap" tabIndex={0} role="region" aria-label="ClinVar results">
        <table className="data-table">
          <thead><tr><th scope="col">Gene</th><th scope="col">Variant</th><th scope="col">Classification</th><th scope="col">Disease</th><th scope="col">Review status</th><th scope="col">Build</th><th scope="col">Identifiers</th></tr></thead>
          <tbody>
            {page.data.length === 0 && <tr><td colSpan={7} className="table-empty">No ClinVar entry matches</td></tr>}
            {page.data.map((v) => (
              <tr key={v.id}>
                <td><span className="gene">{v.gene_symbol ?? "Unknown"}</span></td>
                <td className="mono variant-cell variant-title">{v.name ?? v.hgvs ?? formatLocus(v)}</td>
                <td><Call value={v.clinical_significance} /></td>
                <td>{v.disease_name ?? "Not recorded"}</td>
                <td>{v.review_status ?? "Not recorded"}</td>
                <td>{v.genome_build?.toUpperCase() === "GRCH38" ? `${v.genome_build} (Current)` : v.genome_build || "Unknown"}</td>
                <td className="mono">{[v.variation_id && `VCV${v.variation_id}`, v.rs_id].filter(Boolean).join(" ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page.current_page} lastPage={page.last_page} total={page.total ?? 0} noun="entries" onChange={onPage} />
    </div>
  );
}

export function ClinVarPanel({ initialGene = "" }: { initialGene?: string }) {
  const isAdmin = useAuthStore((s) => s.isAdmin)();
  const [filters, setFilters] = useState<Filters>({ ...NO_FILTERS, gene: initialGene });
  const [page, setPage] = useState(1);
  const { data: status } = useClinVarStatus();
  const active = Boolean(filters.text || filters.gene || filters.significance || filters.pathogenicOnly);
  const search = useClinVarSearch(active ? {
    q: filters.text || undefined,
    gene: filters.gene || undefined,
    significance: filters.significance || undefined,
    pathogenic_only: filters.pathogenicOnly || undefined,
    page,
    per_page: 50,
  } : undefined);
  const change = (next: Partial<Filters>) => { setFilters((f) => ({ ...f, ...next })); setPage(1); };

  return (
    <div className="stack">
      <ClinVarSyncCard onShowAll={() => change(NO_FILTERS)} onShowPathogenic={() => change({ ...NO_FILTERS, pathogenicOnly: true })} />

      {status?.total_variants === 0 ? (
        <div className="empty-state">
          <p className="empty-title">The ClinVar copy is empty</p>
          <p className="empty-message">
            {isAdmin && status.sync_available !== false ? "Run a full sync to download it from NCBI." : "An administrator has to fill it before it can be searched."} Until then, reanalysis and PS1 or PM5 evidence have nothing to compare with.
          </p>
        </div>
      ) : (
        <section className="stack">
          <div className="toolbar filter-bar neo-surface">
            <div className="search-bar">
              <Search size={15} aria-hidden="true" />
              <input type="text" aria-label="Search ClinVar by variant, disease or rs number" placeholder="Variant, disease or rs number" value={filters.text} onChange={(e) => change({ text: e.target.value })} />
            </div>
            <input type="text" className="form-input" style={{ width: 120 }} aria-label="Filter by gene symbol" placeholder="Gene" value={filters.gene} onChange={(e) => change({ gene: e.target.value })} />
            <select className="form-input form-select" aria-label="Filter by classification" value={filters.significance} onChange={(e) => change({ significance: e.target.value })}>
              {SIGNIFICANCE.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <button type="button" className="filter-chip" aria-pressed={filters.pathogenicOnly} onClick={() => change({ pathogenicOnly: !filters.pathogenicOnly })}>Pathogenic or likely pathogenic</button>
            <span className="toolbar-end row-meta">Current reference: {status?.last_sync_build ?? "GRCh38"}</span>
          </div>
          {!active ? <p className="row-meta">Enter a search or choose a filter to list ClinVar entries.</p>
            : search.isLoading ? <div className="skeleton skeleton-card" role="status" aria-label="Searching ClinVar" />
            : search.isError ? <QueryErrorState message="Unable to search ClinVar right now. Please try again." onRetry={() => void search.refetch()} isRetrying={search.isFetching} />
            : search.data && <Results page={search.data} onPage={setPage} />}
        </section>
      )}
    </div>
  );
}
