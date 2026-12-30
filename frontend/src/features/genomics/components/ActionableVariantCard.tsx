import { InlineActionMenu } from "@/features/patient-profile/components/InlineActionMenu";
import { formatDate, humanize } from "@/lib/dates";
import type { GeneDrugInteraction, GenomicVariant, VariantDrugCorrelation } from "../types";
import { formatFraction, formatLocus, formatVariantAlteration, getVariantSignificance } from "../utils/variantClassification";
import { Call } from "./Call";
import { DrugAssociationList } from "./DrugAssociationList";
import { VariantInterpretation } from "./VariantInterpretation";

interface ActionableVariantCardProps {
  variant: GenomicVariant;
  interactions: GeneDrugInteraction[];
  correlations: VariantDrugCorrelation[];
  patientId: number;
}

export function ActionableVariantCard({ variant, interactions, correlations, patientId }: ActionableVariantCardProps) {
  const gene = variant.gene_symbol ?? variant.gene ?? "Unknown gene";
  const alteration = formatVariantAlteration(variant);
  const isSameGene = (symbol: string | null | undefined) => symbol?.toUpperCase() === gene.toUpperCase();
  const associated = interactions.filter((i) => isSameGene(i.gene));
  const received = correlations.filter((c) => c.patient_exposed && isSameGene(c.gene_symbol));
  const facts = [
    variant.variant_type,
    variant.chromosome ? formatLocus(variant) : null,
    variant.allele_frequency != null ? `allele fraction ${formatFraction(variant.allele_frequency)}` : null,
  ].filter(Boolean).join(", ");

  return (
    <article className="panel variant-card" aria-label={`${gene} ${alteration}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="call-change variant-name"><span className="gene">{gene}</span> <span className="mono">{alteration}</span> <Call value={getVariantSignificance(variant)} /></p>
          {facts && <p className="row-meta">{facts}</p>}
        </div>
        <InlineActionMenu recordRef={`genomic:${variant.id}`} domain="genomic" patientId={patientId} label={`${gene} ${alteration}`} />
      </div>
      {received.length > 0 && (
        <section className="mt-3">
          <h4 className="subhead">Associated drugs this patient has received</h4>
          <ul className="rows">
            {received.map((c) => (
              <li key={`${c.drug_name}-${c.exposure_start}`} className="row">
                <span className="lane-key lane-medication" aria-hidden="true" />
                <span className="row-main">
                  <span className="row-title">{c.drug_name}</span>
                  <span className="row-meta">{humanize(c.relationship)}{c.exposure_start ? `, ${formatDate(c.exposure_start)} to ${c.exposure_end ? formatDate(c.exposure_end) : "present"}` : ""}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {associated.length > 0 && (
        <details className="mt-3">
          <summary>{associated.length} {associated.length === 1 ? "drug" : "drugs"} associated with this gene in reference sources</summary>
          <DrugAssociationList interactions={associated} />
        </details>
      )}
      <div className="mt-3"><VariantInterpretation variant={variant} /></div>
    </article>
  );
}
