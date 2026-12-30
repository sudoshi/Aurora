<?php

namespace Database\Seeders\SyntheticCohort\Validation;

use App\Services\Genomics\Acmg\AcmgClassifier;
use App\Services\Genomics\Acmg\AcmgCriteriaCatalog;
use App\Services\Genomics\Acmg\AcmgStrength;
use App\Services\Genomics\Reanalysis\ClassificationBucket;
use App\Services\Genomics\Reanalysis\ReanalysisTransition;
use App\Services\RareDisease\OdysseyStateMachine;
use Database\Seeders\SyntheticCohortSeeder as Cohort;

final class Diagnostics
{
    private array $reference;

    private array $worksheets;

    private array $journeys;

    private int $reviewed = 0;

    public function __construct(private readonly Audit $audit)
    {
        $this->reference = Cohort::data('genomic-reference');
        $this->worksheets = Cohort::data('variant-reviews');
        $this->journeys = Cohort::data('journeys');
    }

    public function verify(object $p): void
    {
        $a = $this->audit;
        $variants = $a->rows('clinical.genomic_variants', $p->id);
        $reported = $a->rows('clinical.observations', $p->id)->where('concept_code', '53037-8');
        $a->check($reported->count() === $variants->count(), "$p->mrn variant and interpretation totals differ");
        foreach ($variants as $v) {
            $locus = $this->reference['transcripts'][$v->gene] ?? null;
            $a->check($locus && $v->chromosome === $locus['chromosome'] && $v->genome_build === $this->reference['assembly']
                && filled($v->zygosity) && filled($v->clinical_significance) && filled($v->actionability),
                "$p->mrn incomplete genomic finding #$v->id");
            $geneLevel = in_array($v->variant_type, ['CNV', 'HLA'], true);
            if ($geneLevel) {
                $a->check($locus && str_contains($v->actionability, (string) $locus['start']) && str_contains($v->actionability, (string) $locus['end'])
                    && $v->position === null && $v->ref_allele === null && $v->alt_allele === null && $v->allele_frequency === null,
                    "$p->mrn gene-level finding #$v->id has unsupported precision or missing interval");
            } else {
                // Match the exact reference allele. Promoter sites can lie outside the transcribed interval.
                $ref = $this->reference['alleles'][$v->variant] ?? null;
                $a->check($ref && preg_match('/^NM_\d+\.\d+:c\./', $v->variant) && $ref['gene'] === $v->gene
                    && $v->chromosome === $ref['chromosome'] && $v->position === $ref['position']
                    && $v->ref_allele === $ref['ref'] && $v->alt_allele === $ref['alt']
                    && in_array($v->variant_type, ['SNV', 'MNV', 'indel'], true)
                    && is_numeric($v->allele_frequency) && $v->allele_frequency > 0 && $v->allele_frequency <= 1,
                    "$p->mrn sequence, coordinates or allele fraction disagree #$v->id");
            }
            $a->check($reported->contains(fn ($o) => str_starts_with($o->observation_name, $v->gene.' ')
                && (str_contains($o->value_text, $v->variant) || ($v->variant === 'MLH1 constitutional whole-gene deletion'
                    && $o->observation_name === 'MLH1 blood dosage interpretation'))), "$p->mrn missing genomic interpretation #$v->id");
        }
        foreach ($this->worksheets[$p->mrn] ?? [] as $hgvs => $expected) {
            $variant = $variants->firstWhere('variant', $hgvs);
            $a->check($variant !== null, "$p->mrn missing constitutional sequence result");
            if ($variant) {
                $this->classification($p, $variant, $expected);
            }
        }
        foreach ($a->rows('clinical.kb_change_alerts', $p->id) as $alert) {
            $this->alert($p, $alert, $variants->firstWhere('id', $alert->genomic_variant_id));
        }
        $histories = $a->rows('app.diagnostic_odysseys', $p->id)->whereNull('deleted_at');
        if (isset($this->journeys[$p->mrn])) {
            $a->check($histories->isNotEmpty(), "$p->mrn missing diagnostic history");
        }
        foreach ($histories as $history) {
            $this->history($p, $history);
        }
    }

    private function classification(object $p, object $v, array $expected): void
    {
        $a = $this->audit;
        $ref = $this->reference['alleles'][$v->variant];
        $canonical = $a->rows('clinical.variant_canonical_ids', $v->id, 'genomic_variant_id')->first();
        $a->check($canonical && $canonical->clinvar_variation_id === (string) $ref['variation_id']
            && $canonical->assembly === $v->genome_build && $canonical->baseline_significance === $ref['germline']
            && $canonical->baseline_review_status === $ref['review'], "$p->mrn invalid canonical evidence for $v->gene");
        $worksheet = $a->rows('clinical.variant_classifications', $v->id, 'genomic_variant_id')
            ->whereNull('deleted_at')->firstWhere('created_at', $expected['assessed_at']);
        $a->check($worksheet !== null, "$p->mrn missing classification for $v->gene");
        if (! $worksheet) {
            return;
        }
        $this->reviewed++;
        $a->when($p, "classification #$worksheet->id", $worksheet->created_at, $worksheet->confirmed_at);
        $criteria = $a->rows('clinical.classification_criteria', $worksheet->id, 'classification_id');
        $a->check($criteria->count() > 0 && $criteria->count() === count($expected['criteria']), "$p->mrn missing classification evidence");
        $applied = [];
        foreach ($criteria as $r) {
            $strength = AcmgStrength::tryFrom($r->applied_strength);
            $valid = $strength && AcmgCriteriaCatalog::exists($r->code) && isset($expected['criteria'][$r->code])
                && $r->applied_strength === $expected['criteria'][$r->code]['strength']
                && $r->points === $strength->points() * (AcmgCriteriaCatalog::category($r->code) === 'benign' ? -1 : 1)
                && filled($r->rationale) && filled($r->evidence_value) && $r->set_by_user_id === $worksheet->created_by;
            $a->check($valid, "$p->mrn invalid classification criterion #$r->id");
            if ($valid) {
                $applied[] = ['code' => $r->code, 'strength' => $strength];
            }
        }
        $score = app(AcmgClassifier::class)->classify($applied);
        $a->check($worksheet->gene_symbol === $v->gene && $worksheet->computed_classification === $score['classification']
            && $worksheet->computed_points === $score['points'], "$p->mrn incorrect ACMG score #$worksheet->id");
        if ($worksheet->status === 'confirmed') {
            $a->check($worksheet->final_classification === $v->clinical_significance && $worksheet->confirmed_at && $worksheet->confirmed_by
                && ($worksheet->final_classification === $score['classification'] || filled($worksheet->override_reason)),
                "$p->mrn incomplete signed interpretation #$worksheet->id");
        } else {
            $a->check(($expected['pending'] ?? false) && $worksheet->status === 'computed' && ! $worksheet->final_classification
                && ! $worksheet->confirmed_at, "$p->mrn invalid pending worksheet #$worksheet->id");
        }
    }

    private function alert(object $p, object $alert, ?object $v): void
    {
        $a = $this->audit;
        $a->when($p, "alert #$alert->id", $alert->created_at, $alert->acknowledged_at);
        $ref = $v ? $this->reference['alleles'][$v->variant] ?? null : null;
        $evidence = json_decode($alert->evidence ?? '{}', true);
        $task = $a->rows('app.patient_tasks', $p->id)->firstWhere('id', $alert->task_id);
        $canonical = $a->rows('clinical.variant_canonical_ids', $alert->genomic_variant_id, 'genomic_variant_id')->first();
        $severity = ReanalysisTransition::severity($alert->from_bucket, $alert->to_bucket, $alert->from_stars, $alert->to_stars);
        $open = $alert->status === 'new';
        $a->check($ref && $canonical && $alert->clinvar_variation_id === $canonical->clinvar_variation_id
            && $alert->clinvar_variation_id === (string) $ref['variation_id'] && $alert->source === 'synthetic'
            && filled($evidence['simulation'] ?? null) && ($evidence['gene'] ?? null) === $v->gene
            && $alert->to_bucket === ClassificationBucket::normalize($ref['germline']) && $alert->to_stars === ClassificationBucket::stars($ref['review'])
            && $severity && $severity === $alert->severity && $task && $task->record_ref === 'genomic:'.$v->id
            && ($open ? ! $alert->acknowledged_at && $task->status === 'pending'
                : $alert->acknowledged_at && $alert->acknowledged_by && filled($alert->resolution_note) && $task->status === 'completed'),
            "$p->mrn invalid simulated reanalysis alert #$alert->id");
    }

    private function history(object $p, object $odyssey): void
    {
        $a = $this->audit;
        $id = $odyssey->id;
        $machine = app(OdysseyStateMachine::class);
        $states = $a->rows('app.odyssey_status_transitions', $id, 'odyssey_id')->sortBy('created_at');
        $a->check($states->count() >= 2 && filled($odyssey->referral_reason) && $a->rows('app.cases', $p->id)->contains('id', $odyssey->case_id),
            "$p->mrn incomplete odyssey #$id");
        $last = $progress = $time = $solved = null;
        foreach ($states as $step) {
            $a->when($p, "transition #$step->id", $step->created_at);
            $a->check($step->from_status === $last && filled($step->note)
                && ($last ? $time < $step->created_at && $machine->canTransition($last, $step->to_status)
                    : $step->to_status === 'referral' && $step->created_at === $odyssey->created_at),
                "$p->mrn invalid odyssey transition #$step->id");
            $time = $step->created_at;
            $last = $step->to_status;
            $progress = $machine->progressStatusFor($last, $progress);
            if ($last === 'diagnosed') {
                $solved = $time;
            }
        }
        $a->check($odyssey->status === $last && $odyssey->progress_status === $progress && $odyssey->solved_at === $solved,
            "$p->mrn odyssey status inconsistent with history #$id");
        $features = $a->rows('app.phenotype_features', $id, 'odyssey_id');
        $a->check($features->where('excluded', false)->isNotEmpty() && $features->where('excluded', true)->isNotEmpty(),
            "$p->mrn needs positive and excluded phenotypes");
        foreach ($features as $r) {
            $hpo = $a->vocabulary['HPO'];
            $a->when($p, "phenotype #$r->id", $r->created_at);
            $a->check(preg_match('/^HP:\d{7}$/D', $r->hpo_id) && ($hpo[$r->hpo_id][1] ?? null) === $r->hpo_label
                && filled($r->evidence) && $r->created_at >= $odyssey->created_at && ($r->excluded
                    ? ! $r->onset_hpo_id && ! $r->severity_hpo_id
                    : str_ends_with($hpo[$r->onset_hpo_id][1] ?? '', ' onset')
                    && in_array($hpo[$r->severity_hpo_id][1] ?? '', ['Mild', 'Moderate', 'Severe', 'Profound'], true)),
                "$p->mrn invalid HPO feature or qualifier #$r->id");
        }
    }

    public function summary(): array
    {
        $a = $this->audit;
        $alerts = $a->all('clinical.kb_change_alerts');
        $a->check($alerts->count() >= 4 && $alerts->count() <= 6
            && ! array_diff(['high', 'medium'], $alerts->pluck('severity')->all())
            && ! array_diff(['new', 'acknowledged', 'dismissed'], $alerts->pluck('status')->all()), 'Missing reanalysis alert volume, status or severity');
        $histories = $a->all('app.diagnostic_odysseys')->whereNull('deleted_at');
        $a->check($histories->count() >= 6 && $histories->pluck('status')->unique()->count() >= 3
            && $histories->contains('progress_status', 'solved') && $histories->where('status', 'closed')->contains('progress_status', 'unsolved'),
            'Missing diagnostic history volume, stage spread, solved or closed unsolved example');

        return ['odysseys' => $histories->count(), 'phenotypes' => $a->all('app.phenotype_features')->count(),
            'transitions' => $a->all('app.odyssey_status_transitions')->count(), 'worksheets' => $this->reviewed,
            'criteria' => $a->all('clinical.classification_criteria')->count(), 'alerts' => $alerts->count()];
    }
}
