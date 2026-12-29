<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\GenomicVariant;
use App\Models\User;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    $this->patient = ClinicalPatient::factory()->create();
    $this->url = '/api/genomics/patients/'.$this->patient->id.'/variant-summary';
    $this->user = User::factory()->create();
    Http::preventStrayRequests();
});

it('reports earlier classified records outside the first page and isolates patients', function () {
    $this->actingAs($this->user, 'sanctum');
    $pk = ['patient_id' => $this->patient->id];
    $earliest = GenomicVariant::factory()->create($pk + ['clinical_significance' => 'Pathogenic', 'variant' => 'original text']);
    GenomicVariant::factory()->create($pk + ['clinical_significance' => 'Pathogenic/Likely_pathogenic']);
    GenomicVariant::factory()->create($pk + ['clinical_significance' => ' LIKELY  pathogenic ']);
    foreach (['VUS', 'Uncertain_significance', 'uncertain significance', null, '', 'Conflicting classifications of pathogenicity', 'Pathogenic|Benign'] as $sig) {
        GenomicVariant::factory()->create($pk + ['clinical_significance' => $sig]);
    }
    GenomicVariant::factory()->count(101)->create($pk + ['clinical_significance' => 'benign']);
    GenomicVariant::factory()->create(['clinical_significance' => 'Pathogenic']);
    $result = $this->getJson($this->url)->assertOk()->assertJsonPath('data.total_variant_count', 111)
        ->assertJsonPath('data.pathogenic_count', 3)->assertJsonPath('data.uncertain_count', 3)
        ->assertJsonPath('data.unclassified_count', 2)->assertJsonPath('data.other_count', 103)
        ->assertJsonPath('data.pathogenic_truncated', false)->assertJsonPath('data.uncertain_truncated', false)
        ->assertJsonCount(3, 'data.pathogenic')->assertJsonCount(3, 'data.uncertain')
        ->assertJsonPath('data.pathogenic.2.id', $earliest->id)->assertJsonPath('data.pathogenic.2.variant', 'original text');
    foreach (['pathogenic', 'uncertain'] as $key) {
        expect(array_unique(array_column($result->json("data.$key"), 'patient_id')))->toBe([$this->patient->id]);
    }
    $this->getJson('/api/genomics/stats')->assertOk()->assertJsonPath('data.pathogenic_count', 4)
        ->assertJsonPath('data.vus_count', 3);
    Http::assertNothingSent();
});

it('bounds each summary group independently and reports both truncations', function () {
    $this->actingAs($this->user, 'sanctum');
    $pk = ['patient_id' => $this->patient->id];
    $path = GenomicVariant::factory()->count(102)->create($pk + ['clinical_significance' => 'likely pathogenic']);
    GenomicVariant::factory()->count(100)->create($pk + ['clinical_significance' => 'VUS']);
    $this->getJson($this->url)->assertOk()->assertJsonPath('data.total_variant_count', 202)
        ->assertJsonPath('data.pathogenic_truncated', true)->assertJsonCount(100, 'data.pathogenic')
        ->assertJsonPath('data.pathogenic.0.id', $path->last()->id)->assertJsonPath('data.uncertain_truncated', false);
    GenomicVariant::factory()->create($pk + ['clinical_significance' => 'VUS']);
    $this->getJson($this->url)->assertOk()->assertJsonPath('data.uncertain_truncated', true)
        ->assertJsonPath('data.uncertain_count', 101)->assertJsonCount(100, 'data.uncertain');
});

it('normalizes exact table filters without conflating pathogenic and likely pathogenic', function () {
    $this->actingAs($this->user, 'sanctum');
    foreach (['pathogenic', 'LIKELY PATHOGENIC', 'likely_pathogenic', 'Conflicting interpretations of pathogenicity', 'VUS', 'Uncertain significance', 'Likely benign'] as $sig) {
        GenomicVariant::factory()->create(['patient_id' => $this->patient->id, 'clinical_significance' => $sig]);
    }
    foreach (['pathogenic' => 1, 'likely pathogenic' => 2, 'uncertain significance' => 2, 'VUS' => 2, 'benign' => 0] as $filter => $count) {
        $this->getJson('/api/genomics/variants?'.http_build_query(['person_id' => $this->patient->id, 'clinvar_significance' => $filter]))
            ->assertOk()->assertJsonPath('meta.total', $count)->assertJsonCount($count, 'data');
    }
});

it('distinguishes no access, no patient and no variants', function () {
    $this->getJson($this->url)->assertUnauthorized();
    $this->actingAs($this->user, 'sanctum')->getJson('/api/genomics/patients/99999999/variant-summary')->assertNotFound();
    $this->getJson($this->url)->assertOk()->assertJsonPath('data.total_variant_count', 0)
        ->assertJsonPath('data.pathogenic', [])->assertJsonPath('data.uncertain', []);
});
