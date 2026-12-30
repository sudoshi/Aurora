import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { useDebounce } from "@/hooks/useDebounce";
import { useGenomicVariants } from "../hooks/useGenomics";
import { usePatientLabels } from "@/features/workspace/usePatientLabels";
import type { GeneDrugInteraction } from "../types";
import { formatFraction, formatVariantAlteration, getVariantSignificance } from "../utils/variantClassification";
import { Call } from "./Call";
import { Pager } from "./Pager";
import { VariantExpandedRow } from "./VariantExpandedRow";

interface GenomicVariantTableProps {
  interactions: GeneDrugInteraction[];
  /** Limits the table to one patient. */
  patientId?: number;
  /** Limits the table to one uploaded file, and shows how each row was matched. */
  uploadId?: number;
  title?: string;
  gene?: string;
  onGeneChange?: (gene: string) => void;
}

const SIGNIFICANCE_OPTIONS = [
  { value: "", label: "Any classification" },
  { value: "pathogenic", label: "Pathogenic" },
  { value: "likely_pathogenic", label: "Likely pathogenic" },
  { value: "pathogenic/likely_pathogenic", label: "Pathogenic / Likely pathogenic (combined)" },
  { value: "oncogenic", label: "Oncogenic" },
  { value: "likely_oncogenic", label: "Likely oncogenic" },
  { value: "VUS", label: "Uncertain significance" },
  { value: "likely_benign", label: "Likely benign" },
  { value: "benign", label: "Benign" },
];

export function GenomicVariantTable({ interactions, patientId, uploadId, title = "All variants", gene, onGeneChange }: GenomicVariantTableProps) {
  const [page, setPage] = useState(1);
  const [significance, setSignificance] = useState("");
  const [typed, setTyped] = useState(gene ?? "");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const nameOf = usePatientLabels();
  const geneText = useDebounce((gene ?? typed).trim(), 250);
  const everyone = patientId == null && uploadId == null;
  const withPatient = patientId == null;

  // A filter set from outside, such as a gene chip, starts from its first page.
  useEffect(() => { setPage(1); setExpandedId(null); }, [gene]);

  const { data, isLoading, isError, isFetching, refetch } = useGenomicVariants({
    ...(patientId != null ? { person_id: patientId } : {}),
    ...(uploadId != null ? { upload_id: uploadId } : {}),
    per_page: 25,
    page,
    ...(significance ? { clinvar_significance: significance } : {}),
    ...(geneText ? { gene: geneText } : {}),
  }, { allPatients: everyone });

  const variants = data?.data ?? [];
  const columns = 6 + (withPatient ? 1 : 0) + (uploadId != null ? 1 : 0);

  return (
    <section>
      <div className="section-head">
        <h3 className="section-title">{title} <span className="tab-count">({(data?.total ?? variants.length).toLocaleString()})</span></h3>
        <span className="section-note">Open a row to classify it against the ACMG criteria.</span>
      </div>
      <div className="toolbar filter-bar neo-surface mb-3">
        <div className="search-bar">
          <Search size={15} aria-hidden="true" />
          <input type="text" aria-label="Filter variants by gene" placeholder="Gene symbol, such as TP53" value={gene ?? typed}
            onChange={(e) => { setPage(1); if (onGeneChange) onGeneChange(e.target.value.toUpperCase()); else setTyped(e.target.value); }} />
        </div>
        <select aria-label="Filter variants by clinical significance" className="form-input form-select" value={significance} onChange={(e) => { setSignificance(e.target.value); setPage(1); }}>
          {SIGNIFICANCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      <div className="panel panel-flush">
        {isLoading ? <p className="p-4 row-meta" role="status">Loading variants...</p>
          : isError ? <div className="p-4"><QueryErrorState compact message="Unable to load variants." onRetry={() => void refetch()} isRetrying={isFetching} /></div>
          : (
            <div className="table-wrap" aria-busy={isFetching} tabIndex={0} role="region" aria-label="Variants">
              <table className="data-table variant-table">
                <thead>
                  <tr>
                    <th scope="col"><span className="sr-only">Details</span></th>
                    <th scope="col">Gene</th><th scope="col">Alteration</th>
                    {withPatient && <th scope="col">Patient</th>}
                    <th scope="col">Type</th><th scope="col" className="right">Allele fraction</th><th scope="col">Classification</th>
                    {uploadId != null && <th scope="col">Patient match</th>}
                  </tr>
                </thead>
                <tbody>
                  {variants.length === 0 && <tr><td colSpan={columns} className="table-empty">No variants match filters</td></tr>}
                  {variants.map((v) => {
                    const open = expandedId === v.id;
                    const symbol = v.gene_symbol ?? v.gene ?? "Unknown";
                    const alteration = formatVariantAlteration(v);
                    return (
                      <Fragment key={v.id}>
                        <tr className={`clickable ${open ? "selected" : ""}`} onClick={() => setExpandedId(open ? null : v.id)}>
                          <td className="expand-cell">
                            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-expanded={open} aria-label={`Details of ${symbol} ${alteration}`}
                              onClick={(e) => { e.stopPropagation(); setExpandedId(open ? null : v.id); }}>
                              {open ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                            </button>
                          </td>
                          <td><span className="gene">{symbol}</span></td>
                          <td className="mono variant-cell">{alteration}</td>
                          {withPatient && <td>{v.person_id != null
                            ? <Link className="link" to={`/profiles/${v.person_id}`} onClick={(e) => e.stopPropagation()}>{nameOf(v.person_id)}</Link>
                            : v.sample_id ? `Sample ${v.sample_id}` : "Unmatched"}</td>}
                          <td>{v.variant_type ?? "Not recorded"}</td>
                          <td className="right num">{formatFraction(v.allele_frequency)}</td>
                          <td><Call value={getVariantSignificance(v)} /></td>
                          {uploadId != null && <td><StateBadge value={v.mapping_status} /></td>}
                        </tr>
                        {open && <tr className="detail-row"><td colSpan={columns}><VariantExpandedRow variant={v} interactions={interactions} /></td></tr>}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        <Pager page={page} lastPage={data?.last_page ?? 1} total={data?.total ?? 0} noun="variants" onChange={(next) => { setPage(next); setExpandedId(null); }} />
      </div>
    </section>
  );
}
