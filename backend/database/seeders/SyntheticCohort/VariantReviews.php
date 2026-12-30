<?php

namespace Database\Seeders\SyntheticCohort;

use App\Services\Genomics\Acmg\AcmgClassifier;
use App\Services\Genomics\Acmg\AcmgCriteriaCatalog;
use App\Services\Genomics\Acmg\AcmgStrength;
use App\Services\Genomics\Acmg\GeneSpecificationResolver;
use App\Services\Genomics\Reanalysis\ClassificationBucket;
use App\Services\Genomics\Reanalysis\ReanalysisTransition;
use Carbon\CarbonImmutable;
use Database\Seeders\SyntheticCohortSeeder as Cohort;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/** Imported case conference worksheets. Somatic results, HLA typing and dosage reports stay in the chart. */
final class VariantReviews
{
    private array $alleles;

    public function __construct(
        private readonly AcmgClassifier $classifier,
        private readonly GeneSpecificationResolver $specifications,
    ) {
        $this->alleles = Cohort::data('genomic-reference')['alleles'];
    }

    public function record(int $patient, string $mrn, array $reviews, int $actor): void
    {
        foreach ($reviews as $hgvs => $review) {
            $ref = $this->alleles[$hgvs];
            $gene = $ref['gene'];
            $golden = str_starts_with($mrn, 'GC-');
            $variant = DB::table('clinical.genomic_variants')->where([
                'source_type' => $golden ? 'golden_cohort' : 'synthetic',
                'source_id' => $golden ? null : (str_starts_with($mrn, 'CX-') ? Cohort::SOURCE.":$mrn:genomic_variants:$gene" : 'demo_seeder_v1'),
                'patient_id' => $patient, 'variant' => $hgvs, 'gene' => $gene, 'genome_build' => 'GRCh38',
                'chromosome' => $ref['chromosome'], 'position' => $ref['position'],
                'ref_allele' => $ref['ref'], 'alt_allele' => $ref['alt'],
                'clinical_significance' => isset($review['pending']) ? 'VUS' : 'pathogenic',
            ])->first();
            if (! $variant) {
                // A clinician may have revised the original finding. Do not attach a different interpretation.
                continue;
            }
            $at = $review['simulation']['when'] ?? $review['assessed_at'];
            $key = ['genomic_variant_id' => $variant->id];
            $canonical = DB::table('clinical.variant_canonical_ids')->where($key)->first();
            if (! $canonical) {
                DB::table('clinical.variant_canonical_ids')->insert($key + [
                    'clinvar_variation_id' => $ref['variation_id'], 'assembly' => $variant->genome_build,
                    'baseline_significance' => $ref['germline'], 'baseline_review_status' => $ref['review'],
                    'baselined_at' => $at, 'canonicalized_at' => $at, 'created_at' => $at, 'updated_at' => $at,
                ]);
            } elseif ($canonical->clinvar_variation_id !== (string) $ref['variation_id'] || $canonical->assembly !== $variant->genome_build) {
                continue;
            }
            $this->worksheet($variant, $review, $actor);
            if (isset($review['simulation'])) {
                $this->alert($variant, $mrn, $ref, $review['simulation'], $actor);
            }
        }
    }

    private function worksheet(object $variant, array $review, int $actor): void
    {
        $when = CarbonImmutable::parse($review['assessed_at'], 'UTC');
        $identity = ['genomic_variant_id' => $variant->id, 'created_by' => $actor, 'created_at' => $when];
        if (DB::table('clinical.variant_classifications')->where($identity)->exists()) {
            return;
        }
        $spec = $this->specifications->resolve($variant->gene);
        $applied = [];
        $rows = [];
        foreach ($review['criteria'] as $code => $item) {
            if (! AcmgCriteriaCatalog::exists($code) || ! $this->specifications->isApplicable($spec, $code)) {
                throw new RuntimeException("Inapplicable $code for $variant->gene.");
            }
            $strength = AcmgStrength::from($item['strength']);
            $applied[] = compact('code', 'strength');
            $rows[] = [
                'code' => $code, 'applied_strength' => $strength->value,
                'points' => $strength->points() * (AcmgCriteriaCatalog::category($code) === 'benign' ? -1 : 1),
                'data_source' => 'manual', 'set_by' => 'curator', 'set_by_user_id' => $actor,
                'evidence_value' => $item['finding'], 'rationale' => $item['rationale'],
                'created_at' => $when, 'updated_at' => $when,
            ];
        }
        $score = $this->classifier->classify($applied);
        $final = ($review['pending'] ?? false) ? null : $variant->clinical_significance;
        $confirmed = $final ? $when->addMinutes(12) : null;
        $override = $final && $final !== $score['classification'];
        if ($override && empty($review['reason'])) {
            throw new RuntimeException("A signed interpretation requires an override reason for $variant->gene.");
        }
        $id = DB::table('clinical.variant_classifications')->insertGetId($identity + [
            'gene_symbol' => $variant->gene, 'gene_specification_id' => $spec['spec_id'],
            'computed_classification' => $score['classification'], 'computed_points' => $score['points'],
            'ruleset_version' => 'acmg-2015-svi-2020', 'final_classification' => $final,
            'status' => $final ? 'confirmed' : 'computed', 'override_reason' => $override ? $review['reason'] : null,
            'confirmed_by' => $confirmed ? $actor : null, 'confirmed_at' => $confirmed, 'updated_at' => $confirmed ?? $when,
        ]);
        foreach ($rows as $row) {
            DB::table('clinical.classification_criteria')->insert($row + ['classification_id' => $id]);
        }
    }

    /** Simulated local baseline changes only. Never write to the ClinVar cache. */
    private function alert(object $variant, string $mrn, array $ref, array $event, int $actor): void
    {
        $number = $ref['variation_id'];
        $delta = hash('sha256', Cohort::SOURCE.":$mrn:$variant->gene:$number");
        if (DB::table('clinical.kb_change_alerts')->where('delta_hash', $delta)->exists()) {
            return;
        }
        $to = ClassificationBucket::normalize($ref['germline']);
        $stars = ClassificationBucket::stars($ref['review']);
        $priority = ReanalysisTransition::severity($event['prior'], $to, $event['prior_stars'], $stars);
        if (! $priority) {
            throw new RuntimeException("Invalid simulated change for $mrn.");
        }
        $when = CarbonImmutable::parse($event['when'], 'UTC');
        $closed = $event['status'] === 'new' ? null : $when->addHours(2);
        $task = DB::table('app.patient_tasks')->insertGetId([
            'patient_id' => $variant->patient_id, 'domain' => 'genomic', 'record_ref' => 'genomic:'.$variant->id,
            'title' => $event['action'], 'description' => 'Synthetic reanalysis exercise. '.$event['context'],
            'priority' => $priority === 'high' ? 'high' : 'normal', 'status' => $closed ? 'completed' : 'pending',
            'created_by' => $actor, 'assigned_to' => $actor, 'due_date' => $when->addDays(3)->toDateString(),
            'completed_at' => $closed, 'completed_by' => $closed ? $actor : null,
            'created_at' => $when, 'updated_at' => $closed ?? $when,
        ]);
        DB::table('clinical.kb_change_alerts')->insert([
            'genomic_variant_id' => $variant->id, 'patient_id' => $variant->patient_id, 'task_id' => $task,
            'source' => 'synthetic', 'clinvar_variation_id' => $number,
            'from_bucket' => $event['prior'], 'to_bucket' => $to,
            'from_stars' => $event['prior_stars'], 'to_stars' => $stars, 'severity' => $priority,
            'evidence' => json_encode([
                'simulation' => 'Fictional local comparison. No historical ClinVar transition is asserted.',
                'context' => $event['context'], 'gene' => $variant->gene,
                'clinvar_significance' => $ref['germline'], 'review_status' => $ref['review'],
                'variation_url' => "https://www.ncbi.nlm.nih.gov/clinvar/variation/$number/",
            ], JSON_THROW_ON_ERROR),
            'delta_hash' => $delta, 'status' => $event['status'],
            'acknowledged_by' => $closed ? $actor : null, 'acknowledged_at' => $closed,
            'resolution_note' => $closed ? $event['context'] : null,
            'created_at' => $when, 'updated_at' => $closed ?? $when,
        ]);
    }
}
