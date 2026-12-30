import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { humanize } from "@/lib/dates";
import { useGeneDrugInteractions, useReferenceDrugInteractions } from "../hooks/useGenomics";
import { EvidenceBadge } from "./EvidenceBadge";

type Source = "library" | "radiogenomics";

interface Row {
  key: string;
  gene: string;
  drug: string;
  drugClass: string | null;
  relationship: string;
  level: string;
  source: string | null;
  verified: string | null;
  detail: string | null;
}

/** Gene and drug evidence that patient records are compared with. */
export function DrugReferenceTab() {
  const [source, setSource] = useState<Source>("library");
  const [search, setSearch] = useState("");
  const [relationship, setRelationship] = useState("");
  const library = useGeneDrugInteractions();
  const radiogenomics = useReferenceDrugInteractions(source === "radiogenomics");
  const query = source === "library" ? library : radiogenomics;

  const rows = useMemo<Row[]>(() => source === "library"
    ? (library.data ?? []).map((i) => ({ key: `l${i.id}`, gene: i.gene, drug: i.drug, drugClass: i.drug_class, relationship: i.relationship, level: i.evidence_level, source: i.source, verified: i.last_verified_at, detail: [i.indication, i.mechanism].filter(Boolean).join(". ") || null }))
    : (radiogenomics.data ?? []).map((i, n) => ({ key: `r${n}`, gene: i.gene_symbol, drug: i.drug_name, drugClass: null, relationship: i.relationship, level: i.evidence_level.replace(/^Level /, ""), source: null, verified: null, detail: i.evidence_summary || i.mechanism })),
  [source, library.data, radiogenomics.data]);

  const relationships = [...new Set(rows.map((r) => r.relationship))].sort();
  const term = search.trim().toLowerCase();
  const shown = rows.filter((r) => (!relationship || r.relationship === relationship) && (!term || `${r.gene} ${r.drug} ${r.drugClass ?? ""}`.toLowerCase().includes(term)));

  return (
    <section>
      <div className="section-head">
        <h2 className="section-title">Gene and drug associations</h2>
        <span className="section-note">Reference evidence. It does not take a patient's other findings into account.</span>
      </div>
      <div className="toolbar filter-bar neo-surface mb-3">
        <div className="segmented" role="group" aria-label="Reference list">
          <button type="button" aria-pressed={source === "library"} onClick={() => { setSource("library"); setRelationship(""); }}>Evidence library</button>
          <button type="button" aria-pressed={source === "radiogenomics"} onClick={() => { setSource("radiogenomics"); setRelationship(""); }}>Used in patient recommendations</button>
        </div>
        <div className="search-bar">
          <Search size={15} aria-hidden="true" />
          <input type="text" aria-label="Filter by gene or drug" placeholder="Gene or drug" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select aria-label="Filter by effect" className="form-input form-select" value={relationship} onChange={(e) => setRelationship(e.target.value)}>
          <option value="">Any effect</option>
          {relationships.map((r) => <option key={r} value={r}>{humanize(r)}</option>)}
        </select>
      </div>
      {query.isError ? <QueryErrorState message="Unable to load the drug associations." onRetry={() => void query.refetch()} isRetrying={query.isFetching} />
        : query.isLoading ? <div className="skeleton skeleton-card" role="status" aria-label="Loading drug associations" />
        : (
          <div className="panel panel-flush">
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Drug and gene reference">
              <table className="data-table">
                <thead><tr><th scope="col">Gene</th><th scope="col">Drug</th><th scope="col">Effect</th><th scope="col">Evidence</th><th scope="col">Basis</th></tr></thead>
                <tbody>
                  {shown.length === 0 && <tr><td colSpan={5} className="table-empty">No association matches</td></tr>}
                  {shown.map((r) => (
                    <tr key={r.key}>
                      <td><span className="gene">{r.gene}</span></td>
                      <td className="strong">{r.drug}{r.drugClass && <span className="row-meta">{r.drugClass}</span>}</td>
                      <td>{humanize(r.relationship)}</td>
                      <td>{source === "library" ? <EvidenceBadge evidenceLevel={r.level} source={r.source} lastVerifiedAt={r.verified} /> : <span className="badge">Level {r.level}</span>}</td>
                      <td>{r.detail ?? "Not recorded"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
    </section>
  );
}
