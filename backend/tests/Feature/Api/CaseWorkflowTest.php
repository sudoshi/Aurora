<?php

use App\Models\ClinicalCase;
use App\Models\Session;
use App\Models\User;
use App\Services\Packs\CardiacHeartTeamPack;
use Database\Seeders\CardiacDemoSeeder;

beforeEach(function () {
    config(['beta.synthetic' => true]);
    $this->owner = User::factory()->create(['email' => 'admin@acumenus.net']);
    $this->reviewer = User::factory()->create(['email' => 'reviewer@aurora.example']);
    app()->call([app(CardiacDemoSeeder::class), 'run']);
    $this->case = ClinicalCase::firstOrFail();
    $this->url = "/api/cases/{$this->case->id}";
    $this->actingAs($this->reviewer, 'sanctum');
});

it('shows only linked non-cancelled meetings and accepts an explicit agenda link on a decision', function () {
    $session = Session::firstOrFail();
    $other = Session::factory()->create(['created_by' => $this->owner->id, 'status' => 'scheduled']);
    $this->getJson($this->url)->assertOk()
        ->assertJsonPath('data.template.slug', CardiacHeartTeamPack::SLUG)
        ->assertJsonCount(20, 'data.template.data_schema')
        ->assertJsonPath('data.can_update', true)
        ->assertJsonCount(1, 'data.agenda_sessions')->assertJsonPath('data.agenda_sessions.0.id', $session->id);
    $proposal = ['decision_type' => 'other', 'recommendation' => 'Review in the synthetic meeting'];
    $this->postJson($this->url.'/decisions', $proposal + ['session_id' => $other->id])->assertUnprocessable();
    $this->postJson($this->url.'/decisions', $proposal + ['session_id' => $session->id])
        ->assertCreated()->assertJsonPath('data.session_id', $session->id);
    $session->update(['status' => 'cancelled']);
    $this->getJson($this->url)->assertJsonCount(0, 'data.agenda_sessions');
    $this->postJson($this->url.'/decisions', $proposal + ['session_id' => $session->id])->assertUnprocessable();
});

it('persists corrections as entered, warns about invalid values and never assigns a score', function () {
    $data = $this->case->structured_data;
    $data['lvef_percent'] = '55';
    $this->putJson($this->url, ['structured_data' => $data, 'state' => 'closed'])
        ->assertOk()->assertJsonPath('meta.warnings', [])->assertJsonPath('data.structured_data.lvef_percent', '55')
        ->assertJsonPath('data.state', 'heart_team_review');
    $data['lvef_percent'] = 'unknown';
    $data['nyha_class'] = 'outside the choices';
    $this->putJson($this->url, ['structured_data' => $data])->assertOk()->assertJsonCount(2, 'meta.warnings');
    $this->putJson($this->url, ['structured_data' => ['nested' => ['unsupported']]])->assertUnprocessable();
    $this->getJson($this->url)->assertJsonPath('data.structured_data.lvef_percent', 'unknown')
        ->assertJsonMissingPath('data.structured_data.score');
});

it('offers the next stages and rejects stale or out-of-sequence submissions', function () {
    $url = $this->url.'/transition';
    $this->getJson($this->url)->assertJsonPath('data.allowed_transitions', ['workup', 'optimization', 'procedure_planning', 'follow_up']);
    $this->postJson($url, ['from' => 'heart_team_review', 'to' => 'procedure'])->assertUnprocessable();
    $input = ['from' => 'heart_team_review', 'to' => 'follow_up'];
    $this->postJson($url, $input)->assertOk()->assertJsonPath('data.state', 'follow_up');
    $this->postJson($url, $input)->assertConflict();
    $this->postJson($url, ['from' => 'follow_up', 'to' => 'closed'])->assertOk()->assertJsonPath('data.state', 'closed');
    $this->getJson($this->url)->assertJsonPath('data.allowed_transitions', []);
    $this->postJson($url, ['from' => 'closed', 'to' => 'workup'])->assertUnprocessable();
});

it('keeps cases outside the team and archived board data read-only', function () {
    $step = ['from' => 'heart_team_review', 'to' => 'workup'];
    $edit = ['structured_data' => ['lvef_percent' => '46']];
    $this->actingAs(User::factory()->create(), 'sanctum');
    $this->getJson($this->url)->assertForbidden();
    $this->putJson($this->url, $edit)->assertForbidden();
    $this->postJson($this->url.'/transition', $step)->assertForbidden();
    $this->case->update(['status' => 'archived']);
    $this->actingAs($this->owner, 'sanctum');
    $this->getJson($this->url)->assertJsonPath('data.can_update', false)->assertJsonPath('data.allowed_transitions', []);
    $this->putJson($this->url, $edit)->assertUnprocessable();
    $this->postJson($this->url.'/transition', $step)->assertUnprocessable();
});
