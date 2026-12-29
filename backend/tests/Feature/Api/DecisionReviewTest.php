<?php

use App\Models\ClinicalCase;
use App\Models\Decision;
use App\Models\User;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    $this->freezeTime();
    $this->reviewer = User::factory()->create();
    $this->caseload = ClinicalCase::factory()->create(['created_by' => $this->reviewer->id]);
    $this->url = "/api/cases/{$this->caseload->id}/decisions";
    $this->actingAs($this->reviewer, 'sanctum');
    $this->response = [
        'decision_type' => 'other', 'recommendation' => 'Plan A',
        'rationale' => 'Initial', 'confidence' => 0.4, 'model' => 'fixture-v1',
        'sources' => [['id' => 'A', 'type' => 'article'], ['id' => 'B', 'type' => 'article']],
    ];
    $this->record = [
        'decision_type' => 'other', 'recommendation' => 'Plan B', 'rationale' => 'Initial!',
        'ai_generated' => true,
        'ai_review' => ['evidence_reviewed' => true, 'accepted_source_indices' => [1], 'reviewer_confidence' => 0.7],
    ];
});

function stagedDecisionReview($test): array
{
    Http::fake([config('services.ai.base_url').'/*' => Http::response($test->response)]);
    $draft = $test->postJson($test->url.'/draft')->assertOk()->json('data');
    expect($draft['expires_at'])->toBe(now()->addMinutes(30)->toIso8601String());

    return [...$test->record, 'draft_id' => $draft['draft_id']];
}

it('records review metrics from original server attribution and only keeps approved sources', function () {
    $record = stagedDecisionReview($this);
    $issued = now();
    $this->travel(125)->seconds();
    $this->postJson($this->url, [
        ...$record, 'ai_model' => 'untrusted', 'ai_confidence' => 0.9,
        'ai_sources' => [['id' => 'unknown']],
    ])->assertCreated()->assertJsonPath('data.ai_review_metrics.confidence_delta', 0.3);
    $decision = Decision::sole();
    expect($decision->ai_model)->toBe('fixture-v1')
        ->and($decision->ai_drafted_at->timestamp)->toBe($issued->timestamp)
        ->and($decision->ai_sources)->toEqual([$this->response['sources'][1]])
        ->and($decision->ai_review_metrics)->toMatchArray([
            'review_seconds' => 125, 'sources_rejected' => 1, 'sources_kept' => 1,
            'recommendation_edit_bytes' => 1, 'rationale_edit_bytes' => 1,
            'reviewer_confidence' => 0.7, 'confidence_delta' => 0.3, 'type_changed' => false,
        ]);
    $this->postJson($this->url, $record)->assertUnprocessable();
    expect(Decision::count())->toBe(1);
});

it('permits an explicit decision not to retain any sources and no confidence assessment', function () {
    $record = stagedDecisionReview($this);
    $record['ai_review'] = ['evidence_reviewed' => true, 'accepted_source_indices' => []];
    $this->postJson($this->url, $record)->assertCreated()
        ->assertJsonPath('data.ai_review_metrics.confidence_delta', null)
        ->assertJsonPath('data.ai_review_metrics.sources_rejected', 2)->assertJsonCount(0, 'data.ai_sources');
});

it('requires complete review and valid source positions', function ($change) {
    $record = stagedDecisionReview($this);
    $this->postJson($this->url, [...$record, 'ai_review' => $change])->assertUnprocessable();
    expect(Decision::count())->toBe(0);
})->with([
    'not confirmed' => [['evidence_reviewed' => false, 'accepted_source_indices' => [1]]],
    'missing indices' => [['evidence_reviewed' => true]],
    'repeated' => [['evidence_reviewed' => true, 'accepted_source_indices' => [0, 0]]],
    'unlisted' => [['evidence_reviewed' => true, 'accepted_source_indices' => [2]]],
    'confidence not normalized' => [['evidence_reviewed' => true, 'accepted_source_indices' => [0], 'reviewer_confidence' => 90]],
]);

it('expires the draft after thirty minutes', function () {
    $record = stagedDecisionReview($this);
    $this->travel(30)->minutes();
    $this->postJson($this->url, $record)->assertUnprocessable();
});

it('binds the review to one case and one reviewer', function () {
    $record = stagedDecisionReview($this);
    $other = ClinicalCase::factory()->create(['created_by' => $this->reviewer->id]);
    $this->postJson("/api/cases/{$other->id}/decisions", $record)->assertUnprocessable();
    $next = User::factory()->create();
    $this->caseload->update(['created_by' => $next->id]);
    $this->actingAs($next, 'sanctum')->postJson($this->url, $record)->assertUnprocessable();
    expect(Decision::count())->toBe(0);
});

it('normalizes and validates draft aliases before storing older client payloads', function () {
    $this->postJson($this->url, [
        'recommendation' => 'Legacy', 'decision_type' => 'other', 'ai_generated' => true, 'confidence' => 80,
    ])->assertUnprocessable();
});

it('declines a malformed successful reply before staging it for review', function () {
    Http::fake([config('services.ai.base_url').'/*' => Http::response(['confidence' => 0.8])]);
    $this->postJson($this->url.'/draft')->assertStatus(502);
});
