<?php

use App\Models\Clinical\GenomicVariant;
use App\Models\ClinicalCase;
use App\Models\User;
use App\Services\AiServiceClient;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;

beforeEach(function () {
    $this->actor = User::factory()->create();
    $this->actingAs($this->actor, 'sanctum');
    config(['services.ai.base_url' => 'http://ai.test']);
    Http::preventStrayRequests();
    Http::fake(['http://ai.test/*' => Http::response(['ok' => true])]);
});

it('uses the dedicated app identity for AI requests and keeps it out of responses', function () {
    $key = bin2hex(random_bytes(32));
    config(['services.ai.token' => $key]);
    $this->withHeader('X-Request-Id', 'integration-request')
        ->postJson('/api/ai/decision-support/trial-match', ['patient_id' => 1])
        ->assertOk()->assertDontSee($key);
    Http::assertSent(fn ($request) => $request->hasHeader('Authorization', 'Bearer '.$key)
        && $request->hasHeader('X-Request-Id', 'integration-request'));
});

it('stops before transmission if the internal service identity is missing', function () {
    config(['services.ai.token' => '']);
    expect(fn () => AiServiceClient::request())->toThrow(ConnectionException::class);
    $this->postJson('/api/ai/similarity/search', ['patient_id' => 1])->assertStatus(503);
    Http::assertNothingSent();
});

it('leaves manual decisions usable while disabling external workflows in the synthetic profile', function () {
    config(['beta.synthetic' => true]);
    $case = ClinicalCase::factory()->create(['created_by' => $this->actor->id]);
    Queue::fake();
    $this->postJson("/api/cases/{$case->id}/decisions/draft")->assertForbidden();
    $this->postJson('/api/ai/abby/draft-decision', ['case_id' => $case->id])->assertForbidden();
    $manual = ['decision_type' => 'other', 'recommendation' => 'Synthetic discussion'];
    $url = "/api/cases/{$case->id}/decisions";
    $this->postJson($url, $manual + ['ai_generated' => true])->assertForbidden();
    $this->postJson($url, $manual + ['ai_model' => 'fictional'])->assertForbidden();
    $this->postJson($url, $manual)->assertCreated();
    foreach (['studies/index-from-dicomweb', 'studies/1/index-series', 'import-local/trigger'] as $path) {
        $this->postJson('/api/imaging/'.$path)->assertForbidden();
    }
    Http::assertNothingSent();
    Queue::assertNothingPushed();
});

it('keeps the internal fingerprint service private and the synthetic briefing offline', function () {
    config(['beta.synthetic' => true]);
    $this->postJson('/api/ai/fingerprint/outcome/compute', ['patient_id' => 1])->assertNotFound();
    $this->postJson('/api/ai/fingerprint/encode/genomic', ['patient_id' => 1])->assertNotFound();
    $this->postJson('/api/ai/decision-support/genomic-briefing', ['patient_id' => 1])->assertForbidden();
    Http::assertNothingSent();
});

it('requires a complete selection and current patient totals before forwarding a briefing', function () {
    config(['beta.synthetic' => false]);
    $variant = GenomicVariant::factory()->create(['clinical_significance' => 'Likely pathogenic']);
    $path = '/api/ai/decision-support/genomic-briefing';
    $body = ['patient_id' => $variant->patient_id, 'total_variant_count' => 1,
        'variants' => [['classification' => 'likely_pathogenic', 'gene' => $variant->gene, 'variant' => 'synthetic']]];
    $this->postJson($path, ['total_variant_count' => 2] + $body)->assertUnprocessable();
    $this->postJson($path, ['variants' => []] + $body)->assertUnprocessable();
    $this->postJson($path, ['variants' => [['classification' => 'other']]] + $body)->assertUnprocessable();
    Http::assertNothingSent();
    $this->postJson($path, $body)->assertOk();
    Http::assertSentCount(1);
});
