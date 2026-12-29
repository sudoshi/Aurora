<?php

use App\Models\ClinicalCase;
use App\Models\Session;
use App\Models\User;

beforeEach(function () {
    $this->owner = User::factory()->create();
    $this->guest = User::factory()->create(['is_active' => true]);
    $this->session = Session::factory()->create(['created_by' => $this->owner->id]);
    $this->prefix = '/api/sessions/'.$this->session->id;
    $this->invite = ['user_id' => $this->guest->id, 'role' => 'presenter'];
});

it('keeps cancellation, reordering and participant controls with the session manager', function () {
    $this->actingAs($this->guest, 'sanctum');
    $this->postJson($this->prefix.'/join', ['role' => 'moderator'])->assertCreated();
    $this->postJson($this->prefix.'/cancel')->assertForbidden();
    $this->putJson($this->prefix.'/cases/reorder', ['case_ids' => [1]])->assertForbidden();
    $this->postJson($this->prefix.'/participants', $this->invite)->assertForbidden();
    $this->deleteJson($this->prefix.'/participants/'.$this->guest->id)->assertForbidden();
    expect($this->session->fresh()->status)->toBe('scheduled');
});

it('cancels only upcoming sessions and closes their attendance and agenda', function () {
    $this->actingAs($this->owner, 'sanctum');
    $this->postJson($this->prefix.'/cancel')->assertOk()->assertJsonPath('data.status', 'cancelled');
    foreach (['cancel', 'join', 'start', 'participants', 'cases'] as $action) {
        $this->postJson($this->prefix.'/'.$action, $this->invite)->assertUnprocessable();
    }
    $this->session->update(['status' => 'live']);
    $this->postJson($this->prefix.'/cancel')->assertUnprocessable();
});

it('orders exactly the current case set, including inaccessible cases without exposing their records', function () {
    $this->actingAs($this->owner, 'sanctum');
    $other = ClinicalCase::factory()->create(['created_by' => $this->guest->id, 'title' => 'Private case']);
    $mine = ClinicalCase::factory()->create(['created_by' => $this->owner->id]);
    $this->session->sessionCases()->create(['case_id' => $mine->id, 'order' => 1]);
    $this->session->sessionCases()->create(['case_id' => $other->id, 'order' => 2]);
    foreach ([[$mine->id], [$other->id, $other->id], [$mine->id, 999999]] as $wrong) {
        $this->putJson($this->prefix.'/cases/reorder', ['case_ids' => $wrong])->assertUnprocessable();
    }
    expect($this->session->sessionCases()->where('case_id', $mine->id)->value('order'))->toBe(1);
    $this->putJson($this->prefix.'/cases/reorder', ['case_ids' => [$other->id, $mine->id]])
        ->assertOk()->assertDontSee('Private case');
    $this->getJson($this->prefix)->assertOk()->assertJsonPath('data.session_cases.0.case_id', $other->id)
        ->assertJsonPath('data.session_cases.0.clinical_case', null)
        ->assertJsonPath('data.session_cases.1.order', 2);
});

it('distinguishes invitation, acceptance, departure, rejoining and removal', function () {
    $this->actingAs($this->owner, 'sanctum');
    $this->postJson($this->prefix.'/participants', $this->invite)->assertCreated()
        ->assertJsonPath('data.joined_at', null);
    $this->postJson($this->prefix.'/participants', $this->invite)->assertUnprocessable();
    $this->actingAs($this->guest, 'sanctum')->postJson($this->prefix.'/join')->assertCreated()
        ->assertJsonPath('data.role', 'presenter');
    $this->postJson($this->prefix.'/leave')->assertOk();
    $this->postJson($this->prefix.'/join')->assertCreated()->assertJsonPath('data.left_at', null);
    $this->actingAs($this->owner, 'sanctum')->deleteJson($this->prefix.'/participants/'.$this->guest->id)->assertOk();
    $this->deleteJson($this->prefix.'/participants/'.$this->guest->id)->assertNotFound();
    expect($this->session->participants()->count())->toBe(1)
        ->and($this->session->participants()->first()->left_at)->not->toBeNull();
});

it('does not invite deactivated users', function () {
    $this->guest->update(['is_active' => false]);
    $this->actingAs($this->owner, 'sanctum')->postJson($this->prefix.'/participants', $this->invite)
        ->assertUnprocessable();
});
