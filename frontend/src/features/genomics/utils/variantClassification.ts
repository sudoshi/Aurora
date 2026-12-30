import type { GenomicVariant } from "../types";

/** Disease-causing labels: germline terms, then the somatic terms for the same finding in a tumor. */
export const PATHOGENIC_NORMALIZED = new Set<string>([
  "pathogenic",
  "likely_pathogenic",
  "pathogenic/likely_pathogenic",
  "oncogenic",
  "likely_oncogenic",
  "oncogenic/likely_oncogenic",
]);

export const UNCERTAIN_NORMALIZED = new Set<string>([
  "vus",
  "uncertain_significance",
]);

export type SignificanceTone =
  | "pathogenic"
  | "likely_pathogenic"
  | "pathogenic_likely_pathogenic"
  | "uncertain"
  | "likely_benign"
  | "benign"
  | "other";

export interface SignificanceBadgeInfo {
  normalized: string;
  label: string;
  tone: SignificanceTone;
}

/**
 * Normalize a clinical significance string using exact case, whitespace, and
 * underscore normalization (never substring classification).
 */
export function normalizeClinicalSignificance(
  significance: string | null | undefined,
): string | null {
  if (!significance) return null;
  const trimmed = significance.trim();
  if (!trimmed) return null;
  return trimmed
    .toLowerCase()
    .replace(/\s*\/\s*/g, "/")
    .replace(/[\s_]+/g, "_");
}

export function getVariantSignificance(
  variant: Pick<GenomicVariant, "clinvar_significance" | "clinical_significance">,
): string | null {
  return variant.clinvar_significance ?? variant.clinical_significance ?? null;
}

export function isPathogenicOrLikelyPathogenic(
  significance: string | null | undefined,
): boolean {
  const normalized = normalizeClinicalSignificance(significance);
  return normalized !== null && PATHOGENIC_NORMALIZED.has(normalized);
}

export function isUncertainSignificance(
  significance: string | null | undefined,
): boolean {
  const normalized = normalizeClinicalSignificance(significance);
  return normalized !== null && UNCERTAIN_NORMALIZED.has(normalized);
}

const EXACT_BADGE_MAP: Record<string, { label: string; tone: SignificanceTone }> = {
  pathogenic: { label: "Pathogenic", tone: "pathogenic" },
  likely_pathogenic: { label: "Likely pathogenic", tone: "likely_pathogenic" },
  "pathogenic/likely_pathogenic": {
    label: "Pathogenic / Likely pathogenic",
    tone: "pathogenic_likely_pathogenic",
  },
  oncogenic: { label: "Oncogenic", tone: "pathogenic" },
  likely_oncogenic: { label: "Likely oncogenic", tone: "likely_pathogenic" },
  "oncogenic/likely_oncogenic": { label: "Oncogenic / Likely oncogenic", tone: "pathogenic_likely_pathogenic" },
  vus: { label: "VUS", tone: "uncertain" },
  uncertain_significance: { label: "Uncertain significance", tone: "uncertain" },
  likely_benign: { label: "Likely benign", tone: "likely_benign" },
  benign: { label: "Benign", tone: "benign" },
  "benign/likely_benign": { label: "Benign / Likely benign", tone: "benign" },
};

/**
 * Resolve badge metadata strictly from exact normalized significance values.
 * Missing/blank values return null; conflicting or unrecognized values remain
 * labeled verbatim under the neutral "other" tone without recategorization.
 */
export function getSignificanceBadge(
  significance: string | null | undefined,
): SignificanceBadgeInfo | null {
  const normalized = normalizeClinicalSignificance(significance);
  if (!normalized) return null;
  const exact = EXACT_BADGE_MAP[normalized];
  if (exact) {
    return { normalized, ...exact };
  }
  return {
    normalized,
    label: significance!.trim(),
    tone: "other",
  };
}

/**
 * Display variant alteration preferring server-provided `v.variant`, falling
 * back to HGVS notation and genomic coordinates.
 */
export function formatVariantAlteration(v: {
  variant?: string | null;
  hgvs_p?: string | null;
  hgvs_c?: string | null;
  chromosome?: string | null;
  position?: number | null;
}): string {
  const rawVariant = v.variant?.trim();
  if (rawVariant) return rawVariant;
  const hgvsP = v.hgvs_p?.trim();
  if (hgvsP) return hgvsP;
  const hgvsC = v.hgvs_c?.trim();
  if (hgvsC) return hgvsC;
  if (v.chromosome && v.position != null) return `${v.chromosome}:${v.position}`;
  if (v.chromosome) return v.chromosome;
  return "—";
}

export function getVariantIdentifierForAi(v: {
  variant?: string | null;
  hgvs_p?: string | null;
  hgvs_c?: string | null;
  chromosome?: string | null;
  position?: number | null;
  variant_type?: string | null;
}): string {
  const alteration = formatVariantAlteration(v);
  if (alteration !== "—") return alteration;
  return v.variant_type?.trim() ?? "";
}

/** Protein change in a form the ACMG evidence check reads, when the record holds one. */
export function proteinChangeOf(v: { variant?: string | null; hgvs_p?: string | null }): string | undefined {
  if (v.hgvs_p?.trim()) return v.hgvs_p.trim();
  const text = v.variant?.trim() ?? "";
  const written = /p\.\(?[A-Za-z]+\d+[A-Za-z*=]+/.exec(text);
  if (written) return written[0].replace("(", "");
  return /^[A-Z]\d+[A-Z*]$/.test(text) ? `p.${text}` : undefined;
}

/** "chr17:7578263 A→G", from whichever parts are recorded. */
export function formatLocus(v: Pick<GenomicVariant, "chromosome" | "position" | "reference_allele" | "alternate_allele">): string {
  const chromosome = v.chromosome ? `chr${v.chromosome.replace(/^chr/i, "")}` : null;
  const place = chromosome && v.position != null ? `${chromosome}:${v.position}` : chromosome;
  const change = v.reference_allele || v.alternate_allele ? `${v.reference_allele ?? "?"}→${v.alternate_allele ?? "?"}` : null;
  return [place, change].filter(Boolean).join(" ") || "Not recorded";
}

export function formatFraction(value: number | string | null | undefined): string {
  return value == null ? "Not recorded" : `${(Number(value) * 100).toFixed(1)}%`;
}
