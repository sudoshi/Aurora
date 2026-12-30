import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useCharacterization } from "../hooks/useAnalysis";
import { BarList } from "./BarList";

export function CharacterizationTab() {
  const { data, isError, isFetching, refetch } = useCharacterization();
  if (isError) return <QueryErrorState message="Unable to load the genomic characterization. Please try again." onRetry={() => void refetch()} isRetrying={isFetching} />;
  if (!data) return <div className="skeleton skeleton-card" role="status" aria-label="Loading genomic characterization" />;
  if (data.total_variants === 0) return <p className="empty-state">No variants are recorded. Upload a VCF, MAF, CSV, TSV or FHIR Genomics file first.</p>;

  const types = Object.entries(data.variant_type_dist).sort(([, a], [, b]) => b - a);
  const buckets = data.tmb_distribution;
  const largest = Math.max(...buckets.map((b) => b.count), 1);

  return (
    <div className="halves">
      <section className="panel">
        <div className="section-head"><h2 className="section-title">Genes most often recorded</h2></div>
        <p className="row-meta mb-3">Share among patients with at least one recorded variant{data.total_patients ? ` (${data.total_patients} patients, ${data.total_variants.toLocaleString()} variants)` : ""}. Choose a gene to list its variants.</p>
        <BarList items={data.top_genes.map((g) => ({ label: g.gene, percent: g.pct, value: `${g.pct}% (${g.n})`, to: `/genomics?gene=${encodeURIComponent(g.gene)}` }))} />
      </section>
      <div className="stack">
        <section className="panel">
          <div className="section-head"><h2 className="section-title">Variant types</h2></div>
          <BarList labelWidth={150} items={types.map(([type, n]) => ({ label: type, percent: (n / data.total_variants) * 100, value: n.toLocaleString() }))} />
        </section>
        <section className="panel">
          <div className="section-head"><h2 className="section-title">Tumor mutational burden</h2></div>
          {buckets.length === 0 ? <p className="row-meta">There is no TMB data computed for the current records.</p>
            : <BarList items={buckets.map((b) => ({ label: b.bucket, percent: (b.count / largest) * 100, value: b.count.toLocaleString() }))} />}
        </section>
      </div>
    </div>
  );
}
