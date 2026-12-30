import { useState } from "react";
import { patientLabel } from "@/lib/patientLabel";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { useStagedVariants } from "../hooks/useGenomics";
import { Pager } from "./Pager";

const FILTERS = [
  { value: "", label: "Every variant" },
  { value: "matched", label: "Matched" },
  { value: "review", label: "Need review" },
  { value: "unmatched", label: "Not matched" },
];

/** The rows of an uploaded file before import, with the reason each was or was not matched to a patient. */
export function StagedVariantTable({ uploadId }: { uploadId: number }) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const { data, isLoading, isError, isFetching, refetch } = useStagedVariants(uploadId, { page, mapping_status: status || undefined });
  if (isError) return <QueryErrorState message="The variants in this file did not load." onRetry={() => void refetch()} isRetrying={isFetching} />;
  return (
    <section>
      <div className="section-head">
        <h2 className="section-title">Variants waiting for import</h2>
        <select className="form-input form-select" style={{ width: "auto" }} aria-label="Match" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
          {FILTERS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="panel panel-flush">
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Variants waiting for import">
          <table className="data-table">
            <thead><tr><th scope="col">Variant</th><th scope="col">Position</th><th scope="col">Sample</th><th scope="col">Match</th></tr></thead>
            <tbody>
              {isLoading && <tr><td colSpan={4}><div className="skeleton skeleton-text" /></td></tr>}
              {data?.data.length === 0 && <tr><td colSpan={4} className="table-empty">No variant is in this state.</td></tr>}
              {data?.data.map((row) => (
                <tr key={row.id}>
                  <td className="strong">{[row.gene_symbol, row.variant].filter(Boolean).join(" ") || "Gene not named"}</td>
                  <td className="mono variant-cell">{row.chromosome}:{row.position} {row.reference_allele}&gt;{row.alternate_allele}</td>
                  <td>{row.sample_id ?? "None"}</td>
                  <td>
                    <span className="meta-line"><StateBadge value={row.mapping_status} />{row.patient && patientLabel(row.patient)}</span>
                    {row.mapping_message && <span className="row-meta">{row.mapping_message}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && <Pager page={page} lastPage={data.last_page} total={data.total} noun="variants" onChange={setPage} />}
      </div>
    </section>
  );
}
