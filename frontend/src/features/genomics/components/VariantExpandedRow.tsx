import { InlineActionMenu } from "@/features/patient-profile/components/InlineActionMenu";
import { VariantClassificationPanel } from "@/features/variant-classification/components/VariantClassificationPanel";
import { humanize } from "@/lib/dates";
import type { GeneDrugInteraction, GenomicVariant } from "../types";
import { formatFraction, formatLocus, formatVariantAlteration, proteinChangeOf } from "../utils/variantClassification";
import { CanonicalIdentifiers } from "./CanonicalIdentifiers";
import { DrugAssociationList } from "./DrugAssociationList";
import { VariantInterpretation } from "./VariantInterpretation";

interface VariantExpandedRowProps {
  variant: GenomicVariant;
  interactions: GeneDrugInteraction[];
}

export function VariantExpandedRow({ variant, interactions }: VariantExpandedRowProps) {
  const gene = variant.gene_symbol ?? variant.gene ?? "Unknown gene";
  const alteration = formatVariantAlteration(variant);
  const associated = interactions.filter((i) => i.gene.toUpperCase() === gene.toUpperCase());
  const facts: [string, string | null | undefined][] = [
    ["Sample", variant.sample_id ?? "Not recorded"],
    ["Position", formatLocus(variant)],
    ["Genome build", variant.genome_build ?? "Not recorded"],
    ["Zygosity", humanize(variant.zygosity)],
    ["Allele fraction", formatFraction(variant.allele_frequency)],
    ["Consequence", humanize(variant.consequence)],
    ["Read depth", variant.read_depth?.toString()],
    ["Quality", variant.quality != null ? `${variant.quality}${variant.filter_status ? ` (${variant.filter_status})` : ""}` : null],
    ["ClinVar disease", variant.clinvar_disease],
    ["ClinVar review", variant.clinvar_review_status],
    ["COSMIC", variant.cosmic_id],
  ];

  return (
    <div className="variant-detail">
      <section className="panel" aria-label={`ACMG classification of ${gene} ${alteration}`}>
        <h4 className="subhead">ACMG classification</h4>
        <VariantClassificationPanel genomicVariantId={variant.id} proteinChange={proteinChangeOf(variant)} />
      </section>
      <div className="stack">
        <section className="panel">
          <div className="flex items-start justify-between gap-3">
            <h4 className="subhead">Variant record</h4>
            {variant.person_id != null && <InlineActionMenu recordRef={`genomic:${variant.id}`} domain="genomic" patientId={variant.person_id} label={`${gene} ${alteration}`} />}
          </div>
          <dl className="definition">
            {facts.map(([label, value]) => value && <div key={label} className="contents"><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </section>
        {associated.length > 0 && (
          <section className="panel">
            <h4 className="subhead">Drugs associated with {gene}</h4>
            <DrugAssociationList interactions={associated} />
          </section>
        )}
        <CanonicalIdentifiers variantId={variant.id} />
        <section className="panel">
          <h4 className="subhead">Interpretation</h4>
          <VariantInterpretation variant={variant} />
        </section>
      </div>
    </div>
  );
}
