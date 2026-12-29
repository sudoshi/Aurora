import { ScanLine, Layers, Brain, Loader2 } from "lucide-react";
import { usePopulationAnalytics } from "../hooks/useImaging";

export function ImagingAnalyticsTab() {
  const { data, isLoading } = usePopulationAnalytics();

  const maxModalityN = data ? Math.max(...data.by_modality.map((m) => m.n), 1) : 1;
  const maxBodyN = data ? Math.max(...data.by_body_part.map((b) => b.n), 1) : 1;

  return (
    <div className="space-y-6">
      {isLoading && (
        <div className="flex items-center gap-2 text-[var(--text-muted)]">
          <Loader2 size={14} className="animate-spin text-[#2DD4BF]" aria-hidden="true" />
          <span className="text-sm">Loading analytics...</span>
        </div>
      )}

      {!isLoading && !data && (
        <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-10 text-center text-sm text-[var(--text-muted)]">
          No imaging analytics data available yet.
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* By Modality */}
          <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4">
            <h2 className="text-sm font-semibold text-[#E8ECF4] mb-4 flex items-center gap-2">
              <ScanLine size={14} className="text-[#60A5FA]" aria-hidden="true" />
              Studies by Modality
            </h2>
            <div className="space-y-2.5">
              {data.by_modality.map((row) => (
                <div key={row.modality}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-mono font-semibold text-[#B4BAC8]">{row.modality}</span>
                    <span className="text-[var(--text-muted)]">
                      {row.n?.toLocaleString() ?? "0"} ({row.unique_persons?.toLocaleString() ?? "0"} persons)
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#0A0A18] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${(row.n / maxModalityN) * 100}%`,
                        backgroundColor: "#2DD4BF",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* By Body Part */}
          <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4">
            <h2 className="text-sm font-semibold text-[#E8ECF4] mb-4 flex items-center gap-2">
              <Layers size={14} className="text-[#60A5FA]" aria-hidden="true" />
              Studies by Body Part
            </h2>
            <div className="space-y-2.5">
              {data.by_body_part.map((row) => (
                <div key={row.body_part_examined}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#B4BAC8]">{row.body_part_examined}</span>
                    <span className="text-[var(--text-muted)]">{row.n?.toLocaleString() ?? "0"}</span>
                  </div>
                  <div className="h-1.5 bg-[#0A0A18] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${(row.n / maxBodyN) * 100}%`,
                        backgroundColor: "#60A5FA",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Top Features */}
          {data.top_features.length > 0 && (
            <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4 lg:col-span-2">
              <h2 className="text-sm font-semibold text-[#E8ECF4] mb-4 flex items-center gap-2">
                <Brain size={14} className="text-[#A78BFA]" aria-hidden="true" />
                Top AI / NLP Features
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {data.top_features.map((f, i) => (
                  <div key={`${f.feature_name}-${i}`} className="rounded-lg bg-[#0A0A18] border border-[#1C1C48] p-3">
                    <p className="font-medium text-sm text-[#E8ECF4] truncate">{f.feature_name}</p>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">{f.feature_type}</p>
                    <p className="text-lg font-semibold font-['IBM_Plex_Mono',monospace] text-[#A78BFA] mt-1">
                      {f.n?.toLocaleString() ?? "0"}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
