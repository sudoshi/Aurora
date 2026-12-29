/**
 * Genomic Analysis Page -- Variant-Outcome Analysis Suite
 *
 * Three analysis panels:
 * 1. Mutation-Survival: Kaplan-Meier curves for Recorded variant vs No matching record
 * 2. Treatment-Variant Matrix: Recorded event rate by gene x drug
 * 3. Genomic Characterization: Gene frequency among patients with recorded variants
 */
import { useRef, useState, type KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dna, BarChart3, Grid3X3, Activity, Loader2, Info, type LucideIcon } from "lucide-react";
import apiClient from "@/lib/api-client";
import { QueryErrorState } from "@/components/ui/QueryErrorState";

// -- Survival data types ----------------------------------------------------

export interface SurvivalPoint {
  t: number;
  e: number;
}

export interface SurvivalData {
  gene: string;
  hgvs?: string;
  mutated: SurvivalPoint[];
  wildtype: SurvivalPoint[];
  n_mutated: number;
  n_wildtype: number;
}

interface MatrixRow {
  gene: string;
  drug: string;
  n: number;
  event_rate: number;
}

interface CharData {
  top_genes: { gene: string; n: number; pct: number }[];
  tmb_distribution: { bucket: string; count: number }[];
  variant_type_dist: Record<string, number>;
  total_variants: number;
}

// -- KM curve computation ---------------------------------------------------
// Groups events by day and applies deaths (e === 1) before censors (e === 0).

// eslint-disable-next-line react-refresh/only-export-components
export function computeKM(events: SurvivalPoint[]): { t: number; s: number }[] {
  if (!events.length) return [];
  const byDay = new Map<number, { deaths: number; censors: number }>();
  for (const { t, e } of events) {
    const bucket = byDay.get(t) ?? { deaths: 0, censors: 0 };
    if (e === 1) bucket.deaths += 1;
    else bucket.censors += 1;
    byDay.set(t, bucket);
  }

  const days = Array.from(byDay.keys()).sort((a, b) => a - b);
  let atRisk = events.length;
  let s = 1.0;
  const curve: { t: number; s: number }[] = [{ t: 0, s: 1 }];

  for (const day of days) {
    const { deaths, censors } = byDay.get(day)!;
    if (deaths > 0 && atRisk > 0) {
      s *= (atRisk - deaths) / atRisk;
      curve.push({ t: day, s: Math.max(0, s) });
    }
    atRisk -= deaths + censors;
  }

  return curve;
}

// -- Inline SVG Kaplan-Meier chart ------------------------------------------

function KaplanMeierChart({ data }: { data: SurvivalData }) {
  const W = 480,
    H = 240,
    PL = 40,
    PR = 10,
    PT = 10,
    PB = 30;
  const recordedKM = computeKM(data.mutated);
  const noMatchKM = computeKM(data.wildtype);
  const totalDeaths = [...data.mutated, ...data.wildtype].filter((p) => p.e === 1).length;

  const maxT = Math.max(...[...data.mutated, ...data.wildtype].map((p) => p.t), 1);

  const xScale = (t: number) => PL + (t / maxT) * (W - PL - PR);
  const yScale = (s: number) => PT + (1 - s) * (H - PT - PB);

  const stepPath = (curve: { t: number; s: number }[]) => {
    if (!curve.length) return "";
    const pts: string[] = [`M${xScale(curve[0].t)},${yScale(curve[0].s)}`];
    for (let i = 1; i < curve.length; i++) {
      pts.push(`H${xScale(curve[i].t)}`);
      pts.push(`V${yScale(curve[i].s)}`);
    }
    pts.push(`H${xScale(maxT)}`);
    return pts.join(" ");
  };

  return (
    <div className="space-y-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Kaplan-Meier plot for ${data.gene}: Recorded variant vs No matching record`}
        className="w-full"
      >
        {/* Grid */}
        {[0.25, 0.5, 0.75, 1.0].map((s) => (
          <line
            key={s}
            x1={PL}
            x2={W - PR}
            y1={yScale(s)}
            y2={yScale(s)}
            stroke="#1C1C48"
            strokeDasharray="3,3"
          />
        ))}
        {/* Y axis labels */}
        {[0, 0.25, 0.5, 0.75, 1.0].map((s) => (
          <text key={s} x={PL - 4} y={yScale(s) + 4} textAnchor="end" fontSize="9" fill="#8E97AE">
            {(s * 100).toFixed(0)}%
          </text>
        ))}
        {/* X axis label */}
        <text x={(W - PL - PR) / 2 + PL} y={H - 4} textAnchor="middle" fontSize="9" fill="#8E97AE">
          Days from first recorded visit
        </text>

        {/* KM curves */}
        {noMatchKM.length > 0 && (
          <path d={stepPath(noMatchKM)} fill="none" stroke="#60A5FA" strokeWidth="1.5" />
        )}
        {recordedKM.length > 0 && (
          <path d={stepPath(recordedKM)} fill="none" stroke="#F0607A" strokeWidth="1.5" />
        )}

        {/* Legend */}
        <rect x={PL + 8} y={PT + 4} width={8} height={2} fill="#F0607A" />
        <text x={PL + 20} y={PT + 10} fontSize="9" fill="#E8ECF4">
          {data.gene} — Recorded variant (n={data.n_mutated})
        </text>
        <rect x={PL + 8} y={PT + 16} width={8} height={2} fill="#60A5FA" />
        <text x={PL + 20} y={PT + 22} fontSize="9" fill="#E8ECF4">
          No matching record (n={data.n_wildtype})
        </text>
      </svg>

      {totalDeaths === 0 && (
        <p role="note" className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-md px-3 py-2">
          No recorded deaths in this cohort — all observations are censored at last recorded visit (curves remain at 100%).
        </p>
      )}
    </div>
  );
}

// -- Treatment matrix heatmap -----------------------------------------------

function TreatmentMatrix({ rows }: { rows: MatrixRow[] }) {
  const genes = [...new Set(rows.map((r) => r.gene))];
  const drugs = [...new Set(rows.map((r) => r.drug))].slice(0, 15);
  const lookup = Object.fromEntries(rows.map((r) => [`${r.gene}|${r.drug}`, r]));

  const maxRate = Math.max(...rows.map((r) => r.event_rate), 0.01);
  const hasAnyEvent = rows.some((r) => r.event_rate > 0);

  const colorFor = (rate: number) => {
    if (rate <= 0) return "#16163A";
    const intensity = Math.round((rate / maxRate) * 200);
    return `rgb(${intensity + 45}, ${Math.max(18, 72 - Math.round(intensity * 0.3))}, ${Math.max(24, 90 - Math.round(intensity * 0.3))})`;
  };

  if (!rows.length) {
    return (
      <p className="text-xs text-[var(--text-muted)] py-4">
        No exposed patients with recorded variants found for the requested genes.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {!hasAnyEvent && (
        <p role="note" className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-md px-3 py-2">
          All cells currently show 0% recorded event rate (no recorded deaths on or after first recorded drug start in this dataset).
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="text-[10px] border-collapse">
          <thead>
            <tr>
              <th scope="col" className="px-2 py-1 text-[var(--text-muted)] font-normal text-left min-w-[60px]">
                Gene
              </th>
              {drugs.map((d) => (
                <th
                  key={d}
                  scope="col"
                  className="px-1 py-1 text-[var(--text-muted)] font-normal"
                  style={{ writingMode: "vertical-rl", transform: "rotate(180deg)", maxWidth: 80 }}
                  title={d}
                >
                  {d.length > 20 ? d.slice(0, 18) + "\u2026" : d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {genes.map((gene) => (
              <tr key={gene}>
                <td className="px-2 py-1 font-semibold text-[#A78BFA]">{gene}</td>
                {drugs.map((drug) => {
                  const cell = lookup[`${gene}|${drug}`];
                  return (
                    <td
                      key={drug}
                      className="w-8 h-8 text-center border border-[#1C1C48]"
                      style={{ backgroundColor: cell ? colorFor(cell.event_rate) : "#10102A" }}
                      title={
                        cell
                          ? `n=${cell.n} exposed patients with recorded ${gene} variant; recorded death rate ${(cell.event_rate * 100).toFixed(1)}%`
                          : "No data"
                      }
                    >
                      {cell ? (
                        <span className="text-[#E8ECF4] text-[9px] font-medium">
                          {(cell.event_rate * 100).toFixed(0)}%
                        </span>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// -- Main page --------------------------------------------------------------

type Tab = "survival" | "matrix" | "characterization";

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "survival", label: "Mutation-Survival", icon: Activity },
  { id: "matrix", label: "Treatment-Variant Matrix", icon: Grid3X3 },
  { id: "characterization", label: "Genomic Characterization", icon: BarChart3 },
];

export default function GenomicAnalysisPage() {
  const [tab, setTab] = useState<Tab>("survival");
  const [gene, setGene] = useState("TP53");
  const [hgvs, setHgvs] = useState("");
  const [matrixGenes, setMatrixGenes] = useState("TP53,BRCA1,BRCA2,EGFR");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      setTab(TABS[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const survivalQuery = useQuery({
    queryKey: ["genomics", "analysis", "survival", gene, hgvs],
    queryFn: async () => {
      const { data } = await apiClient.get("/genomics/analysis/survival", {
        params: { gene, hgvs: hgvs || undefined },
      });
      return data.data as SurvivalData;
    },
    enabled: tab === "survival" && !!gene.trim(),
  });

  const matrixQuery = useQuery({
    queryKey: ["genomics", "analysis", "matrix", matrixGenes],
    queryFn: async () => {
      const genes = matrixGenes
        .split(",")
        .map((g) => g.trim())
        .filter(Boolean);
      const { data } = await apiClient.get("/genomics/analysis/treatment-matrix", {
        params: { "genes[]": genes },
      });
      return data.data as MatrixRow[];
    },
    enabled: tab === "matrix" && !!matrixGenes.trim(),
  });

  const charQuery = useQuery({
    queryKey: ["genomics", "analysis", "characterization"],
    queryFn: async () => {
      const { data } = await apiClient.get("/genomics/analysis/characterization");
      return data.data as CharData;
    },
    enabled: tab === "characterization",
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-9 h-9 rounded-md bg-[#A78BFA]/12 flex-shrink-0">
            <Dna size={18} style={{ color: "#A78BFA" }} aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#E8ECF4]">Variant-Outcome Analysis Suite</h1>
            <p className="text-sm text-[var(--text-muted)]">
              Exploratory cohort summaries from recorded genomic variants and clinical visits
            </p>
          </div>
        </div>
      </div>

      {/* Research-use & methodological scope notice */}
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-lg border border-[#1C1C48] bg-[#10102A] px-4 py-3 text-xs text-[#B4BAC8]"
      >
        <Info size={14} className="mt-0.5 shrink-0 text-[#60A5FA]" aria-hidden="true" />
        <p>
          <strong className="text-[#E8ECF4]">Research Use Only:</strong> Cohorts include only patients with at least one recorded variant. Absence of a matching record does not confirm wild-type status. Time-to-event is measured from first recorded visit to recorded death or last recorded visit (censored at last visit).
        </p>
      </div>

      {/* Accessible tab bar */}
      <div
        role="tablist"
        aria-label="Genomic analysis views"
        className="flex gap-1 border-b border-[#1C1C48] overflow-x-auto"
      >
        {TABS.map(({ id, label, icon: Icon }, idx) => {
          const active = tab === id;
          return (
            <button
              key={id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`analysis-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`analysis-panel-${id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`flex items-center gap-1.5 whitespace-nowrap px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
                active
                  ? "border-[#2DD4BF] text-[#2DD4BF]"
                  : "border-transparent text-[var(--text-muted)] hover:text-[#E8ECF4]"
              }`}
            >
              <Icon size={14} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      <div
        id={`analysis-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`analysis-tab-${tab}`}
      >
        {/* Survival panel */}
        {tab === "survival" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="analysis-gene-input" className="block text-xs text-[var(--text-muted)] mb-1.5">
                  Gene
                </label>
                <input
                  id="analysis-gene-input"
                  value={gene}
                  onChange={(e) => setGene(e.target.value.toUpperCase())}
                  className="w-28 rounded-lg bg-[#10102A] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[#2DD4BF] focus:ring-1 focus:ring-[#2DD4BF]/40 transition-colors"
                  placeholder="TP53"
                />
              </div>
              <div>
                <label htmlFor="analysis-variant-text" className="block text-xs text-[var(--text-muted)] mb-1.5">
                  Exact Variant Text (optional)
                </label>
                <input
                  id="analysis-variant-text"
                  value={hgvs}
                  onChange={(e) => setHgvs(e.target.value)}
                  className="w-48 rounded-lg bg-[#10102A] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[#2DD4BF] focus:ring-1 focus:ring-[#2DD4BF]/40 transition-colors"
                  placeholder="e.g. p.Arg175His"
                />
              </div>
            </div>

            <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4">
              {survivalQuery.isLoading && (
                <div className="flex items-center gap-2 text-[var(--text-muted)] py-8 justify-center">
                  <Loader2 size={18} className="animate-spin text-[#2DD4BF]" aria-hidden="true" />
                  <span className="text-sm">Running survival analysis...</span>
                </div>
              )}
              {survivalQuery.isError && (
                <QueryErrorState
                  message="Survival analysis failed. Please verify genomic and visit records and try again."
                  onRetry={() => void survivalQuery.refetch()}
                  isRetrying={survivalQuery.isFetching}
                />
              )}
              {survivalQuery.data && (
                <>
                  <h2 className="text-sm font-semibold text-[#E8ECF4] mb-3">
                    {survivalQuery.data.gene} {survivalQuery.data.hgvs ?? ""} — Recorded Variant vs No Matching Record
                  </h2>
                  {survivalQuery.data.mutated.length === 0 &&
                  survivalQuery.data.wildtype.length === 0 ? (
                    <p className="text-sm text-[var(--text-muted)] py-4">
                      No cohort observations with recorded variants and visit dates found for{" "}
                      <span className="font-mono text-[#E8ECF4]">{survivalQuery.data.gene}</span>.
                    </p>
                  ) : (
                    <KaplanMeierChart data={survivalQuery.data} />
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* Treatment matrix panel */}
        {tab === "matrix" && (
          <div className="space-y-4">
            <div>
              <label htmlFor="analysis-matrix-genes" className="block text-xs text-[var(--text-muted)] mb-1.5">
                Genes (comma-separated)
              </label>
              <input
                id="analysis-matrix-genes"
                value={matrixGenes}
                onChange={(e) => setMatrixGenes(e.target.value)}
                className="w-full max-w-sm rounded-lg bg-[#10102A] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[#2DD4BF] focus:ring-1 focus:ring-[#2DD4BF]/40 transition-colors"
                placeholder="TP53,BRCA1,BRCA2,EGFR"
              />
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Event rate = distinct patients with a recorded death on or after first recorded drug start divided by exposed patients with a recorded variant in that gene. Descriptive only — does not infer treatment effectiveness.
            </p>
            <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4">
              {matrixQuery.isLoading && (
                <div className="flex items-center gap-2 text-[var(--text-muted)] py-8 justify-center">
                  <Loader2 size={18} className="animate-spin text-[#2DD4BF]" aria-hidden="true" />
                  <span className="text-sm">Loading treatment-variant matrix...</span>
                </div>
              )}
              {matrixQuery.isError && (
                <QueryErrorState
                  message="Failed to load treatment-variant matrix. Please try again."
                  onRetry={() => void matrixQuery.refetch()}
                  isRetrying={matrixQuery.isFetching}
                />
              )}
              {matrixQuery.data && <TreatmentMatrix rows={matrixQuery.data} />}
            </div>
          </div>
        )}

        {/* Characterization panel */}
        {tab === "characterization" && (
          <div className="space-y-4">
            <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4">
              {charQuery.isLoading && (
                <div className="flex items-center gap-2 text-[var(--text-muted)] py-8 justify-center">
                  <Loader2 size={18} className="animate-spin text-[#2DD4BF]" aria-hidden="true" />
                  <span className="text-sm">Loading genomic characterization...</span>
                </div>
              )}
              {charQuery.isError && (
                <QueryErrorState
                  message="Failed to load genomic characterization. Please try again."
                  onRetry={() => void charQuery.refetch()}
                  isRetrying={charQuery.isFetching}
                />
              )}
              {charQuery.data && charQuery.data.total_variants === 0 && (
                <p className="text-sm text-[var(--text-muted)] py-4">
                  No recorded variants available. Upload VCF, MAF, CSV/TSV, or FHIR Genomics files first.
                </p>
              )}
              {charQuery.data && charQuery.data.total_variants > 0 && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-sm font-semibold text-[#E8ECF4] mb-1">
                      Top Recorded Genes
                      <span className="ml-2 text-xs text-[var(--text-muted)] font-normal">
                        ({(charQuery.data.total_variants ?? 0).toLocaleString()} total variants)
                      </span>
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] mb-3">
                      Percentages represent share among patients with at least one recorded variant.
                    </p>
                    <div className="space-y-1.5">
                      {charQuery.data.top_genes.map((g) => (
                        <div key={g.gene} className="flex items-center gap-3">
                          <span className="w-16 text-xs font-semibold text-[#A78BFA] text-right">
                            {g.gene}
                          </span>
                          <div className="flex-1 bg-[#0A0A18] rounded-full h-4 overflow-hidden">
                            <div
                              className="h-4 rounded-full flex items-center justify-end pr-2"
                              style={{
                                width: `${Math.min(100, Math.max(g.pct, 0))}%`,
                                background: "linear-gradient(to right, #2DD4BF, #26B8A5)",
                              }}
                            >
                              <span className="text-[9px] text-[#0A0A18] font-medium">{g.pct}%</span>
                            </div>
                          </div>
                          <span className="w-12 text-xs text-[var(--text-muted)] text-right">
                            {(g.n ?? 0).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {Object.keys(charQuery.data.variant_type_dist).length > 0 && (
                    <div>
                      <h2 className="text-sm font-semibold text-[#E8ECF4] mb-3">Variant Types</h2>
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(charQuery.data.variant_type_dist).map(([type, n]) => (
                          <div
                            key={type}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0A0A18] rounded-lg border border-[#1C1C48]"
                          >
                            <span className="text-xs font-semibold text-[#E8ECF4]">{type}</span>
                            <span className="text-xs text-[var(--text-muted)]">
                              {Number(n).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <h2 className="text-sm font-semibold text-[#E8ECF4] mb-2">
                      Tumor Mutational Burden (TMB)
                    </h2>
                    {charQuery.data.tmb_distribution.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">
                        TMB distribution is not available for current variant records (no TMB data computed).
                      </p>
                    ) : (
                      <div className="flex items-end gap-2 h-24">
                        {charQuery.data.tmb_distribution.map((b) => {
                          const maxCount = Math.max(
                            ...charQuery.data.tmb_distribution.map((x) => x.count),
                            1,
                          );
                          return (
                            <div key={b.bucket} className="flex flex-col items-center gap-1 flex-1">
                              <span className="text-[9px] text-[var(--text-muted)]">{b.count}</span>
                              <div
                                className="w-full rounded-t"
                                style={{
                                  height: `${(b.count / maxCount) * 64}px`,
                                  backgroundColor: "#2DD4BF",
                                }}
                              />
                              <span className="text-[9px] text-[var(--text-muted)]">{b.bucket}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
