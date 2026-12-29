<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\Condition;
use App\Models\Clinical\Measurement;
use App\Models\Clinical\Medication;
use App\Models\ClinicalCase;
use App\Models\User;
use App\Services\Adapters\OmopAdapter;
use App\Services\PatientService;
use Database\Seeders\SuperuserSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;

uses(RefreshDatabase::class);

/**
 * Whichever adapter an operator selects, the app-facing profile, decision
 * drafting and the AI service's read contract must behave the same.
 */
beforeEach(function () {
    app(SuperuserSeeder::class)->run();
    $this->user = User::where('email', 'admin@acumenus.net')->first();
    $this->patient = ClinicalPatient::factory()->create(['mrn' => 'SYNTHETIC-CONTRACT-01']);
    $id = $this->patient->id;
    Condition::create(['patient_id' => $id, 'concept_name' => 'Synthetic condition', 'concept_code' => 'C34.90', 'vocabulary' => 'ICD10CM', 'status' => 'active', 'onset_date' => '2025-11-01']);
    Medication::create(['patient_id' => $id, 'drug_name' => 'Synthetic drug', 'status' => 'active', 'start_date' => '2025-11-05']);
    Measurement::create(['patient_id' => $id, 'measurement_name' => 'CEA', 'value_numeric' => 3.5, 'measured_at' => '2026-01-10 09:15:00']);
});

it('keeps every value the manual profile exposes', function (string $adapter) {
    config(['clinical.adapter' => 'manual']);
    $manual = json_decode(json_encode((new PatientService)->getProfile((string) $this->patient->id)), true);
    config(['clinical.adapter' => $adapter]);
    $projected = json_decode(json_encode((new PatientService)->getProfile((string) $this->patient->id)), true);

    expect(array_keys($projected))->toBe(array_keys($manual));
    foreach (['conditions', 'medications', 'measurements'] as $domain) {
        expect($manual[$domain])->toHaveCount(1);
        expect(array_intersect_key($projected[$domain][0], $manual[$domain][0]))->toEqual($manual[$domain][0]);
    }
})->with(['fhir', 'omop']);

it('links OMOP records to their person in the full profile', function () {
    $profile = (new OmopAdapter)->getFullProfile((string) $this->patient->id);

    foreach (['conditions', 'medications', 'measurements'] as $domain) {
        expect($profile[$domain][0]['omop']['person_id'] ?? null)->toBe($this->patient->id, $domain);
    }
});

it('drafts decisions with the same minimal payload under every adapter', function (string $adapter) {
    config(['clinical.adapter' => $adapter]);
    Http::fake([config('services.ai.base_url').'/*' => Http::response([
        'decision_type' => 'other', 'recommendation' => 'Synthetic',
        'model' => 'fixture-v1', 'confidence' => 0.4, 'sources' => [],
    ], 200)]);
    $case = ClinicalCase::factory()->create([
        'created_by' => $this->user->id, 'patient_id' => $this->patient->id, 'clinical_question' => 'Synthetic question?',
    ]);

    $this->actingAs($this->user, 'sanctum')->postJson("/api/cases/{$case->id}/decisions/draft")
        ->assertOk()->assertJsonPath('data.recommendation', 'Synthetic');

    Http::assertSent(fn ($request) => str_ends_with($request->url(), '/api/ai/abby/draft-decision')
        && $request->data() === [
            'case_id' => $case->id, 'patient_id' => $this->patient->id, 'clinical_question' => 'Synthetic question?',
        ]);
})->with(['manual', 'fhir', 'omop']);

it('keeps the columns the AI decision-drafting service reads', function (string $table, array $columns) {
    // Mirrors the SQL in ai/app/routers/decisions.py, which reads this schema directly.
    expect(Schema::hasColumns("clinical.{$table}", $columns))->toBeTrue();
})->with([
    ['patients', ['id', 'date_of_birth', 'sex']],
    ['conditions', ['patient_id', 'concept_name', 'status', 'onset_date']],
    ['medications', ['patient_id', 'drug_name', 'dose_value', 'dose_unit', 'status', 'start_date']],
    ['measurements', ['patient_id', 'measurement_name', 'value_numeric', 'unit', 'measured_at']],
    ['observations', ['patient_id', 'observation_name', 'value_text', 'observed_at']],
    ['genomic_variants', ['patient_id', 'gene']],
]);
