<?php

use App\Models\ClinicalCase;
use App\Models\Decision;
use App\Models\User;
use App\Services\Packs\CardiacHeartTeamPack;

beforeEach(function () {
    $this->owner = User::factory()->create();
    $this->case = ClinicalCase::factory()->create([
        'status' => 'active',
        'created_by' => $this->owner->id,
        'template_id' => app(CardiacHeartTeamPack::class)->install()->id,
    ]);
    $this->actingAs($this->owner, 'sanctum');
    $this->url = "/api/cases/{$this->case->id}/decisions";
    $this->proposal = ['decision_type' => 'other', 'recommendation' => 'Synthetic review'];
});

it('keeps the team-entered fields with a proposal through voting and finalization', function () {
    $review = [
        'candidacy' => 'undecided', 'optimization_plan' => null,
        'procedural_plan' => str_repeat('a', 2000), 'follow_up_plan' => 'Review the invented inputs',
    ];
    $id = $this->postJson($this->url, $this->proposal + ['board_review' => $review])
        ->assertCreated()->assertJsonPath('data.board_review.candidacy', 'undecided')->json('data.id');
    $this->postJson("/api/decisions/{$id}/vote", ['vote' => 'agree'])->assertOk();
    $this->postJson("/api/decisions/{$id}/finalize", ['status' => 'deferred'])->assertOk();
    $this->getJson($this->url)->assertOk()
        ->assertJsonPath('data.0.board_review.follow_up_plan', $review['follow_up_plan'])
        ->assertJsonPath('data.0.board_review.procedural_plan', $review['procedural_plan'])
        ->assertJsonPath('data.0.board_review.optimization_plan', null);
    expect(Decision::findOrFail($id)->board_review)->toEqual($review);
    $this->actingAs(User::factory()->create(), 'sanctum');
    $this->getJson("/api/decisions/{$id}")->assertForbidden()->assertDontSee($review['follow_up_plan']);
    $this->postJson($this->url, $this->proposal + ['board_review' => $review])->assertForbidden();
});

it('accepts an ordinary proposal on either board and rejects cross-board fields', function () {
    $id = $this->postJson($this->url, $this->proposal)->assertCreated()->json('data.id');
    expect(Decision::findOrFail($id)->board_review)->toBeNull();
    $this->case->update(['template_id' => null]);
    $this->postJson($this->url, $this->proposal + ['board_review' => ['candidacy' => 'candidate']])
        ->assertUnprocessable();
    $this->postJson($this->url, $this->proposal)->assertCreated();
});

it('requires an explicit choice and limits optional text without calculating scores', function () {
    foreach ([
        null, [], 'unknown', ['candidacy' => 'maybe'], ['optimization_plan' => 'test'],
        ['candidacy' => 'deferred', 'score' => 1],
        ['candidacy' => 'candidate', 'procedural_plan' => ['nested']],
        ['candidacy' => 'not_candidate', 'follow_up_plan' => str_repeat('a', 2001)],
    ] as $review) {
        $this->postJson($this->url, $this->proposal + ['board_review' => $review])->assertUnprocessable();
    }
    expect(Decision::count())->toBe(0);
    foreach (['undecided', 'candidate', 'deferred', 'not_candidate'] as $choice) {
        $this->postJson($this->url, $this->proposal + ['board_review' => ['candidacy' => $choice]])
            ->assertCreated()->assertJsonPath('data.board_review', ['candidacy' => $choice]);
    }
});
