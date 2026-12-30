<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\Condition;
use App\Models\Clinical\Measurement;
use App\Models\ClinicalCase;
use App\Models\Decision;
use App\Models\User;

beforeEach(function () {
    $this->owner = User::factory()->create();
    $this->outsider = User::factory()->create();
    $this->patient = ClinicalPatient::factory()->create();
    Condition::create(['patient_id' => $this->patient->id, 'concept_name' => 'Resolved problem', 'status' => 'resolved', 'onset_date' => '2024-01-10']);
    Condition::create(['patient_id' => $this->patient->id, 'concept_name' => 'Index problem', 'status' => 'active', 'onset_date' => '2025-02-10']);
    foreach (['2026-01-02', '2026-01-20', '2026-03-05'] as $date) {
        Measurement::create(['patient_id' => $this->patient->id, 'measurement_name' => 'CEA', 'value_numeric' => 3, 'measured_at' => $date]);
    }
    $this->case = ClinicalCase::factory()->create([
        'created_by' => $this->owner->id, 'patient_id' => $this->patient->id,
        'title' => 'Restricted workspace case', 'status' => 'active',
    ]);
    $this->decision = Decision::create([
        'case_id' => $this->case->id, 'patient_id' => $this->patient->id, 'proposed_by' => $this->owner->id,
        'decision_type' => 'referral', 'recommendation' => 'Restricted workspace recommendation', 'status' => 'proposed',
    ]);
    $this->row = fn (User $user): array => collect($this->actingAs($user, 'sanctum')
        ->getJson('/api/workspace/patients')->assertOk()->json('data'))->firstWhere('id', $this->patient->id);
});

it('reports record counts, monthly activity and the active index problem', function () {
    $row = ($this->row)($this->owner);

    expect($row['counts'])->toMatchArray(['condition' => 2, 'measurement' => 3])
        ->and($row['activity']['measurement'])->toBe(['2026-01' => 2, '2026-03' => 1])
        ->and($row['primary_condition'])->toBe('Index problem')
        ->and($row['case']['id'])->toBe($this->case->id);
});

it('does not reveal a case to users outside its team', function () {
    expect(($this->row)($this->outsider)['case'])->toBeNull();

    $this->actingAs($this->outsider, 'sanctum')->getJson('/api/workspace/overview')->assertOk()
        ->assertJsonPath('data.counts.open_cases', 0)
        ->assertJsonPath('data.counts.open_decisions', 0)
        ->assertDontSee('Restricted workspace');
});

it('lists a decision as awaiting the vote only until the user votes', function () {
    $overview = fn () => $this->actingAs($this->owner, 'sanctum')->getJson('/api/workspace/overview')->assertOk();

    $overview()->assertJsonPath('data.counts.needs_my_vote', 1)->assertJsonPath('data.votes_needed.0.id', $this->decision->id);
    $this->postJson("/api/decisions/{$this->decision->id}/vote", ['vote' => 'agree'])->assertOk();
    $overview()->assertJsonPath('data.counts.needs_my_vote', 0)->assertJsonPath('data.counts.open_decisions', 1);
});

it('requires authentication', function () {
    $this->getJson('/api/workspace/overview')->assertUnauthorized();
    $this->getJson('/api/workspace/patients')->assertUnauthorized();
});
