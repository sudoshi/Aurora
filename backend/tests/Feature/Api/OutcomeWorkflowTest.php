<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\OutcomeTrajectory;
use App\Models\User;
use App\Services\OutcomeService;
use Database\Seeders\FingerprintPermissionSeeder;
use Database\Seeders\SuperuserSeeder;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    config(['beta.synthetic' => true]);
    $this->seed([SuperuserSeeder::class, FingerprintPermissionSeeder::class]);
    $this->patient = ClinicalPatient::factory()->create();
    $this->url = "/api/fingerprint/patients/{$this->patient->id}/outcome";
    $this->clinician = User::factory()->create()->assignRole('attending');
    $this->scores = [
        'patient_id' => $this->patient->id, 'calculation_version' => OutcomeTrajectory::CALCULATION_VERSION,
        'tumor_response' => 0.0, 'treatment_tolerance' => null, 'care_intensity' => null,
        'disease_stability' => null, 'lab_trajectory' => null, 'composite' => 0.0,
    ];
    Http::preventStrayRequests();
});

it('records manual reviews separately without falsely stamping a computed date', function () {
    $this->actingAs($this->clinician, 'sanctum');
    $this->getJson($this->url)->assertOk()->assertJsonPath('data.has_outcome', false);
    $this->putJson($this->url.'/assess', [
        'clinician_rating' => 'mixed', 'decision_tags' => ['synthetic review'],
    ])->assertOk()->assertJsonPath('data.clinician_rating', 'mixed');
    $this->getJson($this->url)->assertOk()->assertJsonPath('data.assessment.assessed_by', $this->clinician->name)
        ->assertJsonPath('data.assessment.decision_tags.0', 'synthetic review')
        ->assertJsonPath('data.computed.computed_at', null);
    expect(OutcomeTrajectory::first()->computed_at)->toBeNull();
    $this->putJson('/api/fingerprint/patients/99999999/outcome/assess', ['clinician_rating' => 'mixed'])->assertNotFound();
    Http::assertNothingSent();
});

it('hides unversioned calculations, preserves manual fields and accepts measured zeroes', function () {
    $this->actingAs($this->clinician, 'sanctum');
    OutcomeTrajectory::create([
        'patient_id' => $this->patient->id, 'clinician_rating' => 'mixed', 'computed_at' => now()->subDay(),
        'tumor_response_score' => 1, 'composite_score' => 1,
    ]);
    $this->getJson($this->url)->assertOk()->assertJsonPath('data.has_outcome', true)
        ->assertJsonPath('data.computed.sub_scores.tumor_response', null)
        ->assertJsonPath('data.computed.composite_score', null)
        ->assertJsonPath('data.computed.computed_at', null)
        ->assertJsonPath('data.assessment.rating', 'mixed');
    Http::fake(['*' => Http::response($this->scores)]);
    app(OutcomeService::class)->computeTrajectory($this->patient->id);
    $this->getJson($this->url)->assertOk()->assertJsonPath('data.assessment.rating', 'mixed')
        ->assertJsonPath('data.computed.composite_score', 0)
        ->assertJsonPath('data.computed.calculation_version', 'confirmed-assessments-v2')
        ->assertJsonPath('data.computed.sub_scores.tumor_response', 0)
        ->assertJsonPath('data.computed.sub_scores.lab_trajectory', null);
});

it('preserves earlier results and manual assessments on computation failure', function (array $bad, int $status) {
    Http::fake(['*' => Http::response($bad + $this->scores, $status)]);
    $trajectory = OutcomeTrajectory::create([
        'patient_id' => $this->patient->id, 'clinician_rating' => 'mixed', 'computed_at' => now()->subDay(),
        'calculation_version' => OutcomeTrajectory::CALCULATION_VERSION, 'tumor_response_score' => 0.5, 'composite_score' => 0.5,
    ])->fresh();
    expect(fn () => app(OutcomeService::class)->computeTrajectory($this->patient->id))->toThrow(UnexpectedValueException::class);
    expect($trajectory->fresh()->getAttributes())->toBe($trajectory->getAttributes());
})->with([
    'different patient' => [['patient_id' => 0], 200],
    'wrong model' => [['calculation_version' => 'v1'], 200],
    'all missing' => [['tumor_response' => null, 'composite' => null], 200],
    'inconsistent sum' => [['tumor_response' => null], 200],
    'not a number' => [['care_intensity' => 'UNKNOWN'], 200],
    'out of range' => [['composite' => 1.1], 200],
    'service down' => [[], 503],
]);

it('creates no computed outcome row on transport failure or an incomplete response', function () {
    Http::fake(['*' => Http::response(['patient_id' => $this->patient->id, 'calculation_version' => OutcomeTrajectory::CALCULATION_VERSION])]);
    expect(fn () => app(OutcomeService::class)->computeTrajectory($this->patient->id))->toThrow(UnexpectedValueException::class);
    config(['services.ai.token' => null]);
    expect(fn () => app(OutcomeService::class)->computeTrajectory($this->patient->id))->toThrow(UnexpectedValueException::class);
    expect(OutcomeTrajectory::count())->toBe(0);
    Http::assertSentCount(1);
});

it('allows the support team to read but not assess outcomes', function () {
    $this->actingAs(User::factory()->create()->assignRole('data_analyst'), 'sanctum');
    $this->getJson($this->url)->assertOk();
    $this->putJson($this->url.'/assess', ['clinician_rating' => 'good'])->assertForbidden();
    expect(OutcomeTrajectory::count())->toBe(0);
});
