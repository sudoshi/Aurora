import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useImagingFeatures } from "../hooks/useImaging";
import type { ImagingFeature } from "../types";

function ConfidenceBar({ v }: { v: number | null }) {
  if (v === null) return <span className="text-[var(--text-muted)]">--</span>;
  const pct = Math.round(v * 100);
  const barColor = pct >= 80 ? "#2DD4BF" : pct >= 60 ? "#F59E0B" : "#F0607A";
  return (
    <div className="flex items-center gap-2">
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Confidence ${pct}%`}
        className="flex-1 h-1.5 bg-[#0A0A18] rounded-full overflow-hidden"
      >
        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: barColor }} />
      </div>
      <span className="text-xs text-[var(--text-muted)] w-8 text-right">{pct}%</span>
    </div>
  );
}

export function ImagingFeaturesTab() {
  const [featureType, setFeatureType] = useState("");
  const { data, isLoading } = useImagingFeatures({
    feature_type: featureType || undefined,
    per_page: 50,
  });

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="imaging-feature-type" className="block text-xs text-[var(--text-muted)] mb-1.5">
          Feature Type
        </label>
        <select
          id="imaging-feature-type"
          className="w-52 rounded-lg bg-[#10102A] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] focus:outline-none focus:border-[#2DD4BF] transition-colors"
          value={featureType}
          onChange={(e) => setFeatureType(e.target.value)}
        >
          <option value="">All feature types</option>
          <option value="nlp_finding">NLP Finding</option>
          <option value="ai_classification">AI Classification</option>
          <option value="radiomic">Radiomic</option>
          <option value="manual">Manual</option>
        </select>
      </div>

      <div className="rounded-lg border border-[#1C1C48] bg-[#10102A]">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#1C1C48]">
                {["Feature", "Type", "Body Site", "Value", "Algorithm", "Confidence", "OMOP Concept"].map(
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
              {isLoading && (
                <tr>
                  <td colSpan={7} className="text-center py-10">
                    <Loader2 size={20} className="animate-spin text-[#2DD4BF] mx-auto" aria-label="Loading features" />
                  </td>
                </tr>
              )}
              {!isLoading && !data?.data?.length && (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-sm text-[var(--text-muted)]">
                    No features extracted yet. Use &ldquo;Extract NLP&rdquo; on a study to populate.
                  </td>
                </tr>
              )}
              {data?.data?.map((f: ImagingFeature) => (
                <tr key={f.id} className="hover:bg-[#16163A] transition-colors">
                  <td className="px-4 py-3 font-medium text-[#E8ECF4] text-xs">{f.feature_name}</td>
                  <td className="px-4 py-3">
                    <span className="inline-block rounded-full px-2 py-0.5 text-[10px] font-medium bg-[#1C1C48] text-[#B4BAC8]">
                      {f.feature_type}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[var(--text-muted)] text-xs">{f.body_site ?? "--"}</td>
                  <td className="px-4 py-3 text-[#B4BAC8] text-xs">
                    {f.value_as_number !== null
                      ? `${f.value_as_number} ${f.unit_source_value ?? ""}`
                      : f.value_as_string ?? "--"}
                  </td>
                  <td className="px-4 py-3 text-[var(--text-muted)] text-xs">{f.algorithm_name ?? "--"}</td>
                  <td className="px-4 py-3" style={{ width: 140 }}>
                    <ConfidenceBar v={f.confidence} />
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-[var(--text-muted)]">
                    {f.value_concept_id ?? "--"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && (
          <div className="px-4 py-2.5 text-xs text-[var(--text-muted)] border-t border-[#1C1C48]">
            {data.total?.toLocaleString() ?? "0"} total features
          </div>
        )}
      </div>
    </div>
  );
}
