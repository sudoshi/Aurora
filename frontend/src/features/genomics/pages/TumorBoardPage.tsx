/**
 * Molecular Tumor Board Dashboard
 *
 * Per-patient molecular evidence panel:
 * - Recorded variants with Aurora clinical significance and actionability tier
 * - Patient demographics
 * - Outcomes from molecularly similar patients (excluding index patient, grouped by common recorded gene)
 * - Drug exposure patterns in similar patients
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Dna,
  User,
  Users,
  Pill,
  FileText,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Info,
} from "lucide-react";
import apiClient from "@/lib/api-client";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { PatientAutocomplete } from "@/components/ui/PatientAutocomplete";

interface Variant {
  id: number;
  gene: string | null;
  variant?: string | null;
  hgvs_p: string | null;
  hgvs_c: string | null;
  variant_type: string | null;
  variant_class: string | null;
  clinical_significance?: string | null;
  clinvar_significance: string | null;
  clinvar_id: string | null;
  allele_frequency: number | null;
  zygosity: string | null;
  chromosome: string | null;
  position: number | null;
}

interface SimilarOutcome {
  gene: string;
  n_similar: number;
  median_survival_days: number | null;
  event_rate: number;
}

interface DrugPattern {
  drug: string;
  n: number;
  pct: number;
}

interface Panel {
  person_id: number;
  variants: Variant[];
  demographics: Record<string, string | number> | null;
  actionable_genes: string[];
  similar_patients: SimilarOutcome[];
  drug_patterns: DrugPattern[];
  evidence_summary: string;
}

const SIGNIFICANCE_SEVERITY: Record<
  string,
  { color: string; icon: typeof ShieldAlert; label: string }
> = {
  pathogenic: { color: "text-[#F0607A]", icon: ShieldAlert, label: "Pathogenic" },
  "likely pathogenic": { color: "text-orange-400", icon: ShieldAlert, label: "Likely Pathogenic" },
  likely_pathogenic: { color: "text-orange-400", icon: ShieldAlert, label: "Likely Pathogenic" },
  "uncertain significance": { color: "text-amber-400", icon: ShieldQuestion, label: "VUS" },
  vus: { color: "text-amber-400", icon: ShieldQuestion, label: "VUS" },
  "likely benign": { color: "text-blue-400", icon: ShieldCheck, label: "Likely Benign" },
  likely_benign: { color: "text-blue-400", icon: ShieldCheck, label: "Likely Benign" },
  benign: { color: "text-[#2DD4BF]", icon: ShieldCheck, label: "Benign" },
};

function significanceInfo(sig: string | null | undefined) {
  if (!sig) return null;
  const key = sig.toLowerCase().trim();
  for (const [k, v] of Object.entries(SIGNIFICANCE_SEVERITY)) {
    if (key === k || key.includes(k)) return v;
  }
  return { color: "text-[#B4BAC8]", icon: ShieldQuestion, label: sig };
}

function formatAlteration(v: Variant): string {
  if (v.variant) return v.variant;
  if (v.hgvs_p) return v.hgvs_p;
  if (v.hgvs_c) return v.hgvs_c;
  if (v.chromosome && v.position != null) return `${v.chromosome}:${v.position}`;
  return v.chromosome ?? "\u2014";
}

export default function TumorBoardPage() {
  const [submitted, setSubmitted] = useState<number | null>(null);

  const { data: panel, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["genomics", "tumor-board", submitted],
    queryFn: async () => {
      const { data } = await apiClient.get(`/genomics/tumor-board/${submitted}`);
      return data.data as Panel;
    },
    enabled: submitted !== null,
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex items-center justify-center w-9 h-9 rounded-md bg-[#A78BFA]/12 flex-shrink-0">
          <Dna size={18} style={{ color: "#A78BFA" }} aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-[#E8ECF4]">Molecular Tumor Board</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Per-patient molecular evidence panel — recorded variants, similar patient outcomes, and drug patterns
          </p>
        </div>
      </div>

      {/* Research-use & scope notice */}
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-lg border border-[#1C1C48] bg-[#10102A] px-4 py-3 text-xs text-[#B4BAC8]"
      >
        <Info size={14} className="mt-0.5 shrink-0 text-[#60A5FA]" aria-hidden="true" />
        <p>
          <strong className="text-[#E8ECF4]">Research Use Only:</strong> Similar-patient outcomes and drug patterns exclude the index patient, group by common recorded gene, and measure survival from first recorded visit. Median survival displays &ldquo;Not reached&rdquo; when not reached (for example when no deaths are recorded in synthetic datasets).
        </p>
      </div>

      {/* Patient search */}
      <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4">
        <label htmlFor="tumor-board-patient-search" className="block text-xs text-[var(--text-muted)] mb-2">
          Select Patient (Name, MRN, or Patient ID)
        </label>
        <PatientAutocomplete
          id="tumor-board-patient-search"
          placeholder="Search patient by name, MRN, or ID..."
          submitLabel="Load Panel"
          onSelect={(patientId) => setSubmitted(patientId)}
        />
      </div>

      {isLoading && (
        <div className="flex items-center gap-2 text-[var(--text-muted)] py-8 justify-center">
          <Loader2 size={20} className="animate-spin text-[#2DD4BF]" aria-hidden="true" />
          <span className="text-sm">Building evidence panel...</span>
        </div>
      )}

      {isError && (
        <QueryErrorState
          message="Failed to load panel. Check that the patient exists and genomic data is available."
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      )}

      {panel && !isLoading && (
        <div className="space-y-4">
          {/* Evidence summary banner */}
          <div className="rounded-lg border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 p-4">
            <div className="flex items-start gap-2">
              <FileText size={16} className="text-[#2DD4BF] flex-shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-[#E8ECF4] mb-1">Evidence Summary</h2>
                <p className="text-sm text-[#B4BAC8]">{panel.evidence_summary}</p>
                {panel.actionable_genes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {panel.actionable_genes.map((g) => (
                      <span
                        key={g}
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[#F0607A]/15 border border-[#F0607A]/30 text-[#F0607A]"
                      >
                        {g} · Recorded Tier I/II
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Variants */}
            <div className="lg:col-span-2 rounded-lg border border-[#1C1C48] bg-[#10102A]">
              <div className="px-4 py-3 border-b border-[#1C1C48] flex items-center gap-2">
                <Dna size={14} className="text-[#A78BFA]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#E8ECF4]">
                  Recorded Variants ({panel.variants.length})
                </h2>
              </div>
              {panel.variants.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] p-4">
                  No genomic variants on record for this patient.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#1C1C48]">
                        {["Gene", "Variant", "Type", "Actionability", "AF", "Clinical Significance"].map((h) => (
                          <th
                            key={h}
                            scope="col"
                            className="px-3 py-2.5 text-left text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#16163A]">
                      {panel.variants.map((v) => {
                        const rawSig = v.clinical_significance ?? v.clinvar_significance;
                        const sig = significanceInfo(rawSig);
                        const SigIcon = sig?.icon ?? ShieldQuestion;
                        return (
                          <tr key={v.id} className="hover:bg-[#16163A] transition-colors">
                            <td className="px-3 py-2.5 font-semibold text-[#A78BFA]">
                              {v.gene ?? "\u2014"}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-[#B4BAC8]">
                              {formatAlteration(v)}
                            </td>
                            <td className="px-3 py-2.5 text-[var(--text-muted)]">{v.variant_type ?? "\u2014"}</td>
                            <td
                              className="px-3 py-2.5 text-[var(--text-muted)] max-w-[140px] truncate"
                              title={v.variant_class ?? ""}
                            >
                              {v.variant_class ?? "\u2014"}
                            </td>
                            <td className="px-3 py-2.5 text-[var(--text-muted)]">
                              {v.allele_frequency != null
                                ? (v.allele_frequency * 100).toFixed(1) + "%"
                                : "\u2014"}
                            </td>
                            <td className="px-3 py-2.5">
                              {sig ? (
                                <span className={`flex items-center gap-1 ${sig.color}`}>
                                  <SigIcon size={11} aria-hidden="true" />
                                  <span>{sig.label}</span>
                                </span>
                              ) : (
                                <span className="text-[var(--text-muted)]">{"\u2014"}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Right column: demographics + drug patterns */}
            <div className="space-y-4">
              {/* Demographics */}
              {panel.demographics && (
                <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <User size={14} className="text-blue-400" aria-hidden="true" />
                    <h2 className="text-sm font-semibold text-[#E8ECF4]">Demographics</h2>
                  </div>
                  <dl className="space-y-1.5">
                    {Object.entries(panel.demographics).map(([k, v]) => (
                      <div key={k} className="flex justify-between text-xs">
                        <dt className="text-[var(--text-muted)] capitalize">{k.replace(/_/g, " ")}</dt>
                        <dd className="text-[#B4BAC8] font-medium">{String(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {/* Drug patterns */}
              <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Pill size={14} className="text-[#2DD4BF]" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-[#E8ECF4]">
                    Drug Patterns in Similar Patients
                  </h2>
                </div>
                {panel.drug_patterns.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    No recorded drug exposure patterns in molecularly similar patients (excluding index patient).
                  </p>
                ) : (
                  <div className="space-y-2">
                    {panel.drug_patterns.map((d) => (
                      <div key={d.drug} className="flex items-center gap-2">
                        <div className="flex-1 truncate text-xs text-[#B4BAC8]" title={d.drug}>
                          {d.drug}
                        </div>
                        <div className="w-24 bg-[#0A0A18] rounded-full h-1.5 overflow-hidden">
                          <div
                            className="h-1.5 rounded-full"
                            style={{
                              width: `${Math.min(d.pct, 100)}%`,
                              backgroundColor: "#2DD4BF",
                            }}
                          />
                        </div>
                        <span className="text-[10px] text-[var(--text-muted)] w-10 text-right">
                          {d.pct}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Similar patient outcomes */}
          <div className="rounded-lg border border-[#1C1C48] bg-[#10102A]">
            <div className="px-4 py-3 border-b border-[#1C1C48] flex items-center gap-2 flex-wrap">
              <Users size={14} className="text-[#2DD4BF]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#E8ECF4]">
                Outcomes in Molecularly Similar Patients
              </h2>
              <span className="text-xs text-[var(--text-muted)]">
                (grouped by common recorded gene, excluding index patient)
              </span>
            </div>
            {panel.similar_patients.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] p-4">
                No other patients with matching recorded genes found.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#1C1C48]">
                      {["Common Recorded Gene", "Similar Patients (n)", "Median Survival", "Recorded Death Rate"].map(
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
                    {panel.similar_patients.map((s) => (
                      <tr key={s.gene} className="hover:bg-[#16163A] transition-colors">
                        <td className="px-4 py-2.5 font-semibold text-[#A78BFA]">{s.gene}</td>
                        <td className="px-4 py-2.5 text-[#B4BAC8]">
                          {(s.n_similar ?? 0).toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-[#B4BAC8]">
                          {s.median_survival_days !== null
                            ? `${Math.round(s.median_survival_days / 30.4)} months`
                            : "Not reached"}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="w-16 bg-[#0A0A18] rounded-full h-1.5 overflow-hidden">
                              <div
                                className="h-1.5 rounded-full"
                                style={{
                                  width: `${Math.min(s.event_rate * 100, 100)}%`,
                                  backgroundColor: `hsl(${(1 - s.event_rate) * 120}, 60%, 50%)`,
                                }}
                              />
                            </div>
                            <span className="text-[#B4BAC8]">
                              {(s.event_rate * 100).toFixed(1)}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
