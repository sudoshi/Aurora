<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\ClinicalCase;
use App\Models\Session;
use App\Models\User;

beforeEach(function () {
    $this->owner = User::factory()->create();
    $this->patient = ClinicalPatient::factory()->create();
    $this->case = ClinicalCase::factory()->create(['created_by' => $this->owner->id, 'patient_id' => $this->patient->id]);
    $this->session = Session::factory()->create(['created_by' => $this->owner->id]);
    $this->session->update(['status' => 'scheduled']);
    $this->session->cases()->attach($this->case->id, ['order' => 1]);
    $this->actingAs($this->owner, 'sanctum');
    $this->url = "/api/cases/{$this->case->id}/decisions";
    $this->proposal = [
        'session_id' => $this->session->id,
        'decision_type' => 'other',
        'recommendation' => 'Review the synthetic case',
    ];
});

it('links the clinical session and patient and refreshes counts after voting and follow-up updates', function () {
    $id = $this->postJson($this->url, $this->proposal)->assertCreated()
        ->assertJsonPath('data.patient_id', $this->patient->id)->json('data.id');
    foreach (['agree', 'abstain'] as $vote) {
        $this->postJson("/api/decisions/{$id}/vote", ['vote' => $vote])->assertOk();
    }
    $follow = $this->postJson("/api/decisions/{$id}/follow-ups", ['title' => 'Record review'])
        ->assertCreated()->assertJsonPath('data.patient_id', $this->patient->id)->json('data.id');
    $this->patchJson("/api/follow-ups/{$follow}", ['status' => 'completed'])->assertOk();
    $this->getJson($this->url)->assertOk()
        ->assertJsonPath('data.0.votes_count', 1)
        ->assertJsonPath('data.0.votes_summary.agree', 0)
        ->assertJsonPath('data.0.votes_summary.abstain', 1)
        ->assertJsonPath('data.0.follow_ups_count', 1)
        ->assertJsonPath('data.0.follow_ups.0.status', 'completed');
    $this->patchJson("/api/follow-ups/{$follow}", ['status' => 'pending'])
        ->assertOk()->assertJsonPath('data.completed_at', null);
    $this->postJson("/api/decisions/{$id}/finalize", ['status' => 'approved'])->assertOk();
    $this->getJson('/api/decisions/dashboard?status=approved')->assertOk()->assertJsonPath('data.data.0.id', $id);
    $this->getJson('/api/decisions/dashboard?status=rejected')->assertOk()->assertJsonCount(0, 'data.data');
    $this->getJson("/api/patients/{$this->patient->id}/decisions")->assertOk()->assertJsonPath('data.0.id', $id);
});

it('limits decision details, votes and follow-ups to the case team', function () {
    $id = $this->postJson($this->url, $this->proposal)->assertCreated()->json('data.id');
    foreach (['', '/votes', '/follow-ups'] as $suffix) {
        $this->getJson("/api/decisions/{$id}{$suffix}")->assertOk();
    }
    $this->actingAs(User::factory()->create(), 'sanctum');
    foreach (['', '/votes', '/follow-ups'] as $suffix) {
        $this->getJson("/api/decisions/{$id}{$suffix}")->assertForbidden();
    }
});
