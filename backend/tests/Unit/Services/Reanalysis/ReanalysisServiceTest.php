<?php

use App\Models\Clinical\ClinVarVariant;
use App\Models\Clinical\GenomicVariant;
use App\Models\Clinical\KbChangeAlert;
use App\Models\Clinical\VariantCanonicalId;
use App\Models\PatientTask;
use App\Models\User;
use App\Services\Genomics\Reanalysis\ReanalysisService;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(fn () => $this->service = app(ReanalysisService::class));

function seedReclassified(string $from, string $to, string $reviewStatus = 'criteria provided, multiple submitters, no conflicts'): GenomicVariant
{
    User::factory()->create(); // system actor for created_by
    $variant = GenomicVariant::factory()->create([
        'gene' => 'TESTGENEX', 'chromosome' => '17', 'position' => 43045712, 'ref_allele' => 'G', 'alt_allele' => 'A',
    ]);
    VariantCanonicalId::factory()->create([
        'genomic_variant_id' => $variant->id, 'clinvar_variation_id' => '55555',
        'baseline_significance' => $from, 'baseline_review_status' => 'criteria provided, single submitter',
        'baselined_at' => now()->subMonths(6),
    ]);
    ClinVarVariant::create([
        'variation_id' => '55555', 'chromosome' => '17', 'position' => 43045712,
        'reference_allele' => 'G', 'alternate_allele' => 'A', 'genome_build' => 'GRCh38',
        'gene_symbol' => 'TESTGENEX', 'clinical_significance' => $to, 'review_status' => $reviewStatus, 'is_pathogenic' => true,
    ]);

    return $variant;
}

it('raises a high-severity alert + a patient task on a VUS->Pathogenic reclassification', function () {
    $variant = seedReclassified('Uncertain significance', 'Pathogenic');

    $count = $this->service->run();

    expect($count)->toBe(1);
    $alert = KbChangeAlert::first();
    expect($alert->severity)->toBe('high');
    expect($alert->from_bucket)->toBe('vus');
    expect($alert->to_bucket)->toBe('pathogenic');
    expect($alert->task_id)->not->toBeNull();
    expect(PatientTask::find($alert->task_id)->patient_id)->toBe($variant->patient_id);
    expect(VariantCanonicalId::first()->baseline_significance)->toBe('Pathogenic');
});

it('does not alert on non-bucket-crossing churn', function () {
    seedReclassified('Pathogenic', 'Likely pathogenic');
    expect($this->service->run())->toBe(0);
    expect(KbChangeAlert::count())->toBe(0);
});

it('is idempotent — a second run with no new change creates no duplicate', function () {
    seedReclassified('Uncertain significance', 'Pathogenic');
    $this->service->run();
    $this->service->run();
    expect(KbChangeAlert::count())->toBe(1);
});

it('ignores a stale row stored under another build label', function () {
    seedReclassified('Uncertain significance', 'Uncertain significance');
    $current = ClinVarVariant::sole();
    ClinVarVariant::create([...$current->only($current->getFillable()), 'genome_build' => '1', 'clinical_significance' => 'Pathogenic']);
    $current->delete();
    ClinVarVariant::create($current->only($current->getFillable()));

    expect($this->service->run())->toBe(0);
});

it('alerts every patient who has the reclassified variant', function () {
    $first = seedReclassified('Uncertain significance', 'Pathogenic');
    $second = GenomicVariant::factory()->create(['gene' => 'TESTGENEX']);
    VariantCanonicalId::factory()->create([...VariantCanonicalId::sole()->only([
        'clinvar_variation_id', 'baseline_significance', 'baseline_review_status', 'baselined_at',
    ]), 'genomic_variant_id' => $second->id]);

    expect($this->service->run())->toBe(2);
    expect(KbChangeAlert::pluck('patient_id')->sort()->values()->all())->toBe(collect([$first->patient_id, $second->patient_id])->sort()->values()->all());
    expect($this->service->run())->toBe(0);
});

it('reports a change that recurs after being reversed', function () {
    seedReclassified('Uncertain significance', 'Pathogenic');

    // The fourth change repeats the second exactly, stars included.
    foreach (['Pathogenic', 'Uncertain significance', 'Pathogenic', 'Uncertain significance'] as $significance) {
        $this->travel(1)->months();
        ClinVarVariant::sole()->update(['clinical_significance' => $significance]);
        expect($this->service->run())->toBe(1);
    }
});
