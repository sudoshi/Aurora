import { useState } from "react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useDebounce } from "@/hooks/useDebounce";
import { useSurvival } from "../hooks/useAnalysis";
import { SurvivalChart } from "./SurvivalChart";

export function SurvivalTab() {
  const [gene, setGene] = useState("TP53");
  const [variant, setVariant] = useState("");
  const query = useSurvival(useDebounce(gene.trim(), 350), useDebounce(variant.trim(), 350));
  const observed = (query.data?.mutated.length ?? 0) + (query.data?.wildtype.length ?? 0);

  return (
    <div className="stack">
      <div className="form-grid max-w-xl">
        <div className="form-group">
          <label className="form-label" htmlFor="analysis-gene">Gene</label>
          <input id="analysis-gene" className="form-input" value={gene} onChange={(e) => setGene(e.target.value.toUpperCase())} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="analysis-variant">Exact variant text (optional)</label>
          <input id="analysis-variant" className="form-input" placeholder="p.Arg175His" value={variant} onChange={(e) => setVariant(e.target.value)} />
        </div>
      </div>
      {gene.trim() === "" ? <p className="row-meta">Enter a gene to compare patients with and without a recorded variant.</p>
        : query.isError ? <QueryErrorState message="The survival analysis failed. Please try again." onRetry={() => void query.refetch()} isRetrying={query.isFetching} />
        : !query.data ? <div className="skeleton skeleton-card" role="status" aria-label="Running survival analysis" />
        : observed === 0 ? <p className="row-meta">No patient with a recorded variant and dated visits was found for {query.data.gene}.</p>
        : <div className="panel"><SurvivalChart data={query.data} /></div>}
    </div>
  );
}
