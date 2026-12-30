<?php

namespace App\Services\Genomics\Acmg;

use App\Models\Clinical\ClinVarVariant;
use App\Models\Clinical\GenomicVariant;

/**
 * Conservative auto-population of the SAFE ACMG criteria from data Aurora has
 * (population AF, calibrated in-silico score). Returns proposed criteria as
 * ['code','strength','data_source','evidence_value']; everything stays overridable.
 */
class AcmgAutoEvidence
{
    // Pejaver 2022 calibrated REVEL thresholds.
    private const PP3_STRONG = 0.932;

    private const PP3_MODERATE = 0.773;

    private const PP3_SUPPORTING = 0.644;

    private const BP4_STRONG = 0.016;

    private const BP4_MODERATE = 0.183;

    private const BP4_SUPPORTING = 0.290;

    public function __construct(private GeneSpecificationResolver $resolver) {}

    /**
     * @return array<int, array{code:string,strength:string,data_source:string,evidence_value:string}>
     */
    public function fromFrequency(string $gene, float $populationAf, ?string $disease = null): array
    {
        $spec = $this->resolver->resolve($gene, $disease);
        $ev = sprintf('gnomAD AF=%g', $populationAf);
        $out = [];

        if ($populationAf > $spec['af_threshold_ba1']) {
            $out[] = ['code' => 'BA1', 'strength' => 'strong', 'data_source' => 'auto:gnomad', 'evidence_value' => $ev];
        } elseif ($populationAf > $spec['af_threshold_bs1']) {
            $out[] = ['code' => 'BS1', 'strength' => 'strong', 'data_source' => 'auto:gnomad', 'evidence_value' => $ev];
        } elseif ($populationAf <= $spec['af_threshold_pm2']) {
            $out[] = ['code' => 'PM2', 'strength' => 'supporting', 'data_source' => 'auto:gnomad', 'evidence_value' => $ev];
        }

        return $out;
    }

    /**
     * @return array<int, array{code:string,strength:string,data_source:string,evidence_value:string}>
     */
    public function fromInSilico(float $revel): array
    {
        $ev = sprintf('REVEL=%g', $revel);

        $strength = match (true) {
            $revel >= self::PP3_STRONG => 'strong',
            $revel >= self::PP3_MODERATE => 'moderate',
            $revel >= self::PP3_SUPPORTING => 'supporting',
            default => null,
        };
        if ($strength !== null) {
            return [['code' => 'PP3', 'strength' => $strength, 'data_source' => 'auto:insilico', 'evidence_value' => $ev]];
        }

        $strength = match (true) {
            $revel <= self::BP4_STRONG => 'strong',
            $revel <= self::BP4_MODERATE => 'moderate',
            $revel <= self::BP4_SUPPORTING => 'supporting',
            default => null,
        };
        if ($strength !== null) {
            return [['code' => 'BP4', 'strength' => $strength, 'data_source' => 'auto:insilico', 'evidence_value' => $ev]];
        }

        return [];
    }

    /**
     * PS1 (same amino-acid change) / PM5 (same residue, different change) by matching
     * the variant's protein change against pathogenic ClinVar variants in the same gene.
     * PS1 needs a different nucleotide change, so a variant never supports itself.
     *
     * @return array<int, array{code:string,strength:string,data_source:string,evidence_value:string}>
     */
    public function fromClinVar(string $gene, ?string $proteinHgvs, ?GenomicVariant $variant = null): array
    {
        $target = HgvsProtein::parse($proteinHgvs);
        if ($target === null) {
            return [];
        }

        // Same-residue (PS1/PM5) matches must contain the residue number in their HGVS,
        // so prefilter on it to avoid loading every pathogenic record for hot genes
        // (BRCA1/TP53 hold thousands); the exact parse below still confirms ref+position.
        $candidates = ClinVarVariant::current()
            ->where('gene_symbol', $gene)
            ->where('is_pathogenic', true)
            // The title carries the protein change. Older rows have it only in hgvs.
            ->whereRaw('coalesce(name, hgvs) like ?', ['%'.$target['position'].'%'])
            ->orderBy('variation_id')
            ->orderBy('id')
            ->selectRaw('coalesce(name, hgvs) as hgvs')->addSelect(['id', 'variation_id', 'position', 'reference_allele', 'alternate_allele', 'genome_build'])
            ->cursor();

        $sameResidueDifferentAa = false;

        foreach ($candidates as $cv) {
            $other = HgvsProtein::parse($cv->hgvs);
            if ($other === null || $other['ref'] !== $target['ref'] || $other['position'] !== $target['position']) {
                continue;
            }
            if ($other['alt'] === $target['alt']) {
                if ($variant !== null && ! $this->isAnotherNucleotideChange($variant, $cv)) {
                    continue;
                }

                return [[
                    'code' => 'PS1', 'strength' => 'strong', 'data_source' => 'auto:clinvar',
                    'evidence_value' => 'ClinVar pathogenic '.$cv->hgvs.($cv->variation_id ? " (VID {$cv->variation_id})" : ''),
                ]];
            }
            $sameResidueDifferentAa = true;
        }

        if ($sameResidueDifferentAa) {
            return [[
                'code' => 'PM5', 'strength' => 'moderate', 'data_source' => 'auto:clinvar',
                'evidence_value' => "Different pathogenic missense at residue {$target['ref']}{$target['position']} in ClinVar",
            ]];
        }

        return [];
    }

    /** False unless the coordinates prove it: without them the ClinVar record may be this same variant. */
    private function isAnotherNucleotideChange(GenomicVariant $variant, ClinVarVariant $known): bool
    {
        if (! $variant->ref_allele || ! $variant->alt_allele || ! $known->reference_allele || ! $known->alternate_allele) {
            return false;
        }
        if (strcasecmp($variant->ref_allele, $known->reference_allele) !== 0
            || strcasecmp($variant->alt_allele, $known->alternate_allele) !== 0) {
            return true;
        }

        return $variant->position !== null && $known->position !== null
            && $variant->genome_build !== null && $variant->genome_build === $known->genome_build
            && (int) $variant->position !== (int) $known->position;
    }
}
