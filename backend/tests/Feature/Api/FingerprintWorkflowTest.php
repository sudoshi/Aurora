<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\GenomicVariant;
use App\Models\Clinical\PatientFingerprint;
use App\Models\Clinical\SimilaritySearch;
use App\Models\User;
use Database\Seeders\FingerprintPermissionSeeder;
use Database\Seeders\SuperuserSeeder;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Support\Facades\Http;
use Spatie\Permission\Models\Role;

beforeEach(function () {
    config(['beta.synthetic' => true]);
    $this->seed([SuperuserSeeder::class, FingerprintPermissionSeeder::class]);
    $this->patient = ClinicalPatient::factory()->create();
    $this->clinician = User::factory()->create()->assignRole('attending');
    $this->endpoint = "/api/fingerprint/patients/{$this->patient->id}";
    Http::preventStrayRequests();
});

function syntheticFingerprintResponse(ClientRequest $request, int $index = 0): array
{
    $vector = array_fill(0, 256, 0);
    $vector[$index] = 1;

    return [
        'patient_id' => $request['patient_id'],
        'dimension' => basename($request->url()),
        'encoder_version' => 'structured-v3',
        'vector' => json_encode($vector),
        'confidence' => 0.5,
    ];
}

it('grants fresh installation roles as intended without undoing customized roles on reseed', function () {
    $admin = User::where('email', 'admin@acumenus.net')->firstOrFail();
    $analyst = User::factory()->create()->assignRole('data_analyst');
    expect($admin->can('fingerprint.admin'))->toBeTrue()
        ->and($this->clinician->can('fingerprint.encode'))->toBeTrue()
        ->and($this->clinician->can('fingerprint.admin'))->toBeFalse()
        ->and($analyst->can('fingerprint.search'))->toBeTrue()
        ->and($analyst->can('fingerprint.encode'))->toBeFalse();
    $role = Role::findByName('fellow', 'sanctum');
    try {
        $role->revokePermissionTo('fingerprint.assess');
        $this->seed(SuperuserSeeder::class);
        expect($role->fresh()->hasPermissionTo('fingerprint.assess'))->toBeFalse();
    } finally {
        FingerprintPermissionSeeder::grantDefaults($role);
    }
    config(['beta.synthetic' => false]);
    expect(fn () => app(FingerprintPermissionSeeder::class)->run())->toThrow(RuntimeException::class);
});

it('keeps observer reads and writes out of the fingerprint workspace', function () {
    $this->actingAs(User::factory()->create()->assignRole('observer'), 'sanctum');
    $this->getJson($this->endpoint)->assertForbidden();
    $this->getJson($this->endpoint.'/outcome')->assertForbidden();
    $this->postJson($this->endpoint.'/encode')->assertForbidden();
    $this->postJson('/api/fingerprint/search', ['patient_id' => $this->patient->id])->assertForbidden();
    Http::assertNothingSent();
});

it('returns a usable setup state with no input records and rejects unknown weight keys', function () {
    $this->actingAs($this->clinician, 'sanctum');
    $this->getJson($this->endpoint)->assertOk()->assertJsonPath('data.has_fingerprint', false);
    $this->postJson($this->endpoint.'/encode')->assertUnprocessable();
    $this->postJson('/api/fingerprint/encode-batch', ['patient_ids' => [$this->patient->id]])->assertForbidden();
    $payload = ['patient_id' => $this->patient->id];
    $this->postJson('/api/fingerprint/search', $payload)->assertOk()
        ->assertJsonPath('data.results', [])->assertJsonStructure(['data' => ['meta' => ['error', 'weights_used']]]);
    $this->postJson('/api/fingerprint/search', $payload + ['weights' => ['other' => [1]]])->assertUnprocessable();
    $this->getJson('/api/fingerprint/patients/99999999')->assertNotFound();
    expect(SimilaritySearch::first()->result_count)->toBe(0)
        ->and(PatientFingerprint::count())->toBe(0);
    Http::assertNothingSent();
});

it('roundtrips pgvector and ranks compatible encoders only without serializing vectors', function () {
    $this->withToken($this->clinician->createToken('workflow')->plainTextToken);
    $patients = ClinicalPatient::factory()->count(3)->create();
    $far = $patients[0];
    $near = $patients[1];
    $legacy = $patients[2];
    Http::fake(fn (ClientRequest $request) => Http::response(syntheticFingerprintResponse($request, $request['patient_id'] === $far->id ? 1 : 0)));
    foreach ([$this->patient, $far, $near, $legacy] as $patient) {
        GenomicVariant::factory()->create(['patient_id' => $patient->id, 'gene' => 'EXAMPLE']);
        $patient->conditions()->create(['concept_name' => 'Synthetic condition', 'domain' => 'rare_disease']);
        $encoded = $this->postJson("/api/fingerprint/patients/{$patient->id}/encode")->assertOk()
            ->assertJsonPath('data.has_fingerprint', true)
            ->assertJsonPath('data.dimension_count', 2)
            ->assertJsonPath('data.encoder_version', 'structured-v3')
            ->assertJsonPath('data.confidence.genomic', 0.5)
            ->assertJsonMissingPath('data.genomic_vector')
            ->assertJsonStructure(['data' => ['dimensions', 'confidence', 'encoded_at']])->json('data');
        expect($this->getJson("/api/fingerprint/patients/{$patient->id}")->assertOk()->json('data'))->toEqual($encoded);
    }
    PatientFingerprint::where('patient_id', $legacy->id)->update(['encoder_version' => 'v1.0']);
    $this->getJson("/api/fingerprint/patients/{$legacy->id}")->assertOk()->assertJsonPath('data.has_fingerprint', false);
    $this->getJson('/api/fingerprint/stats')->assertOk()->assertJsonPath('data.total_fingerprinted', 3);
    $payload = ['patient_id' => $this->patient->id];
    $response = $this->postJson('/api/fingerprint/search', $payload + ['weights' => ['clinical' => 0.5, 'volumetric' => 0.5]])->assertOk()
        ->assertJsonPath('data.meta.weights_used.clinical', 1)
        ->assertJsonPath('data.meta.weights_used.volumetric', 0)
        ->assertJsonPath('data.meta.result_count', 2)
        ->assertJsonPath('data.results.0.patient_id', $near->id)
        ->assertJsonPath('data.results.0.patient.primary_conditions.0', 'Synthetic condition')
        ->assertJsonPath('data.results.0.composite_score', 1)
        ->assertJsonPath('data.results.1.patient_id', $far->id)
        ->assertJsonPath('data.results.1.composite_score', 0)
        ->assertJsonPath('data.results.1.genomic_similarity', null)
        ->assertJsonPath('data.results.1.dimensions_matched', ['clinical']);
    expect(SimilaritySearch::first()->result_patient_ids)->toBe([$near->id, $far->id]);
    $this->postJson('/api/fingerprint/search', $payload + ['weights' => ['volumetric' => 1]])
        ->assertOk()->assertJsonCount(0, 'data.results')->assertJsonStructure(['data' => ['meta' => ['error']]]);
    Http::assertSentCount(8);
});

it('refuses a broken second dimension without replacing a previous fingerprint', function (array $bad) {
    $this->actingAs($this->clinician, 'sanctum');
    $existing = PatientFingerprint::create(['patient_id' => $this->patient->id, 'encoder_version' => 'previous']);
    GenomicVariant::factory()->create(['patient_id' => $this->patient->id]);
    $this->patient->conditions()->create(['concept_name' => 'Synthetic condition']);
    Http::fake(function (ClientRequest $request) use ($bad) {
        $overrides = str_ends_with($request->url(), '/clinical') ? $bad : [];

        return Http::response($overrides + syntheticFingerprintResponse($request));
    });
    $this->postJson($this->endpoint.'/encode')->assertStatus(503);
    Http::assertSentCount(2);
    expect($existing->fresh()->encoder_version)->toBe('previous')->and($existing->fresh()->genomic_vector)->toBeNull();
})->with([
    'different patient' => [['patient_id' => 0]],
    'wrong dimension' => [['dimension' => 'genomic']],
    'old version' => [['encoder_version' => 'v1.0']],
    'wrong width' => [['vector' => '[1]']],
    'zero vector' => [['vector' => json_encode(array_fill(0, 256, 0))]],
    'nonnumeric' => [['vector' => json_encode(array_fill(0, 256, 'x'))]],
    'bad confidence' => [['confidence' => 1.1]],
]);

it('fails visibly when the encoder is unavailable or rejects the input', function (int $status, int $expected) {
    $this->actingAs($this->clinician, 'sanctum');
    GenomicVariant::factory()->create(['patient_id' => $this->patient->id]);
    if ($status === 0) {
        config(['services.ai.token' => null]);
    } else {
        Http::fake(['*' => Http::response([], $status)]);
    }
    $this->postJson($this->endpoint.'/encode')->assertStatus($expected);
    expect(PatientFingerprint::count())->toBe(0);
})->with([[0, 503], [422, 422], [500, 503]]);

it('reports the exact completed batch count on failure and allows a targeted retry', function () {
    $admin = User::where('email', 'admin@acumenus.net')->firstOrFail();
    $this->actingAs($admin, 'sanctum');
    $next = ClinicalPatient::factory()->create();
    GenomicVariant::factory()->create(['patient_id' => $this->patient->id]);
    Http::fake(fn (ClientRequest $request) => Http::response(syntheticFingerprintResponse($request)));
    $this->postJson('/api/fingerprint/encode-batch', ['patient_ids' => [$this->patient->id, $next->id]])
        ->assertUnprocessable()->assertJsonPath('errors.completed', 1);
    GenomicVariant::factory()->create(['patient_id' => $next->id]);
    $this->postJson('/api/fingerprint/encode-batch', ['patient_ids' => [$next->id]])->assertOk()
        ->assertJsonPath('data.0.dimension_count', 1);
    expect(PatientFingerprint::count())->toBe(2);
});
