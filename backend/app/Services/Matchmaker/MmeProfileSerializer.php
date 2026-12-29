<?php

namespace App\Services\Matchmaker;

use App\Models\Clinical\GenomicVariant;
use App\Models\DiagnosticOdyssey;

class MmeProfileSerializer
{
    /** @return array{patient: array<string,mixed>} */
    public function serialize(DiagnosticOdyssey $odyssey): array
    {
        $contact = config('services.mme.contact');

        $features = $odyssey->phenotypeFeatures()->get()->map(fn ($f) => array_filter([
            'id' => $f->hpo_id,
            'label' => $f->hpo_label,
            'observed' => $f->excluded ? 'no' : 'yes',
            'ageOfOnset' => $f->onset_hpo_id,
        ], fn ($v) => $v !== null && $v !== ''))->values()->all();

        $genomicFeatures = GenomicVariant::where('patient_id', $odyssey->patient_id)
            ->whereNotNull('gene')
            ->where('gene', '!=', GenomicVariant::UNKNOWN_GENE)
            ->get()
            ->map(fn ($v) => array_filter([
                'gene' => ['id' => $v->gene],
                // MME requires an assembly with coordinates, so an unknown build shares the gene only.
                'variant' => $v->genome_build === null ? null : array_filter([
                    'assembly' => $v->genome_build,
                    'referenceName' => $v->chromosome ? ltrim((string) $v->chromosome, 'chr') : null,
                    'start' => $v->position !== null ? (int) $v->position - 1 : null,
                    'referenceBases' => $v->ref_allele,
                    'alternateBases' => $v->alt_allele,
                ], fn ($x) => $x !== null && $x !== ''),
                'zygosity' => match (strtolower((string) $v->zygosity)) {
                    'homozygous' => 2,
                    'heterozygous', 'hemizygous' => 1,
                    default => null,
                },
            ], fn ($x) => $x !== null && $x !== []))->values()->all();

        return [
            'patient' => array_filter([
                // De-identified (D2): no free-text label/title — it can carry a
                // name or MRN, and MME crosses the institution boundary in both
                // directions. Identity is the pseudonymous odyssey id; matching
                // uses HPO features + variants with contact-mediated follow-up.
                'id' => 'aurora-odyssey-'.$odyssey->id,
                'contact' => $contact,
                'species' => 'NCBITaxon:9606',
                'features' => $features,
                'genomicFeatures' => $genomicFeatures,
            ], fn ($v) => $v !== null && $v !== []),
        ];
    }
}
