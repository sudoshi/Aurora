<?php

use App\Models\CaseTeamMember;
use App\Models\ClinicalCase;
use App\Models\Session;
use App\Models\SessionCase;
use App\Models\SessionParticipant;
use App\Models\User;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

beforeEach(function () {
    $this->owner = User::factory()->create();
    $this->outsider = User::factory()->create();
    $this->session = Session::factory()->create(['created_by' => $this->owner->id, 'status' => 'scheduled']);
    $this->case = ClinicalCase::factory()->create([
        'created_by' => $this->owner->id,
        'title' => 'Restricted case title',
        'summary' => 'Restricted case summary',
    ]);
});

function sessionCaseFor(Session $session, ClinicalCase $case): SessionCase
{
    return SessionCase::create([
        'session_id' => $session->id,
        'case_id' => $case->id,
        'order' => 1,
        'time_allotted_minutes' => 15,
        'status' => 'pending',
    ]);
}

it('withholds case content in a session from users without case access', function () {
    sessionCaseFor($this->session, $this->case);

    $response = $this->actingAs($this->outsider, 'sanctum')
        ->getJson("/api/sessions/{$this->session->id}")
        ->assertOk()
        ->assertJsonPath('data.session_cases.0.case_id', $this->case->id)
        ->assertJsonPath('data.session_cases.0.clinical_case', null);

    expect($response->getContent())
        ->not->toContain('Restricted case title')
        ->not->toContain('Restricted case summary');
});

it('does not grant case content by self-joining a session', function () {
    sessionCaseFor($this->session, $this->case);

    $this->actingAs($this->outsider, 'sanctum')
        ->postJson("/api/sessions/{$this->session->id}/join", ['role' => 'moderator'])
        ->assertCreated();

    $this->actingAs($this->outsider, 'sanctum')
        ->getJson("/api/sessions/{$this->session->id}")
        ->assertOk()
        ->assertJsonPath('data.session_cases.0.clinical_case', null);
});

it('shows case content to the case creator and team members', function () {
    sessionCaseFor($this->session, $this->case);
    $member = User::factory()->create();
    CaseTeamMember::create(['case_id' => $this->case->id, 'user_id' => $member->id, 'role' => 'reviewer', 'invited_at' => now()]);

    foreach ([$this->owner, $member] as $user) {
        $this->actingAs($user, 'sanctum')
            ->getJson("/api/sessions/{$this->session->id}")
            ->assertOk()
            ->assertJsonPath('data.session_cases.0.clinical_case.title', 'Restricted case title');
    }
});

it('filters case content per case within one session', function () {
    sessionCaseFor($this->session, $this->case);
    $own = ClinicalCase::factory()->create(['created_by' => $this->outsider->id]);
    sessionCaseFor($this->session, $own);

    $cases = collect($this->actingAs($this->outsider, 'sanctum')
        ->getJson("/api/sessions/{$this->session->id}")
        ->assertOk()
        ->json('data.session_cases'))->keyBy('case_id');

    expect($cases[$this->case->id]['clinical_case'])->toBeNull();
    expect($cases[$own->id]['clinical_case']['id'])->toBe($own->id);
});

it('forbids adding a case the user cannot access', function () {
    $ownSession = Session::factory()->create(['created_by' => $this->outsider->id]);

    $this->actingAs($this->outsider, 'sanctum')
        ->postJson("/api/sessions/{$ownSession->id}/cases", ['case_id' => $this->case->id])
        ->assertForbidden();

    expect(SessionCase::where('session_id', $ownSession->id)->exists())->toBeFalse();
});

it('lets a clinician submit their own case to another users session', function () {
    $own = ClinicalCase::factory()->create(['created_by' => $this->outsider->id]);

    $this->actingAs($this->outsider, 'sanctum')
        ->postJson("/api/sessions/{$this->session->id}/cases", ['case_id' => $own->id])
        ->assertCreated();
});

it('forbids non-managers from changing the session', function (string $method, string $suffix, array $payload) {
    $this->actingAs($this->outsider, 'sanctum')
        ->json($method, "/api/sessions/{$this->session->id}{$suffix}", $payload)
        ->assertForbidden();

    $fresh = $this->session->fresh();
    expect($fresh)->not->toBeNull();
    expect($fresh->trashed())->toBeFalse();
    expect($fresh->status)->toBe('scheduled');
    expect($fresh->title)->toBe($this->session->title);
})->with([
    'update' => ['PUT', '', ['title' => 'Hijacked']],
    'delete' => ['DELETE', '', []],
    'start' => ['POST', '/start', []],
    'end' => ['POST', '/end', []],
]);

it('does not let a self-assigned moderator manage the session', function () {
    SessionParticipant::create([
        'session_id' => $this->session->id,
        'user_id' => $this->outsider->id,
        'role' => 'moderator',
        'joined_at' => now(),
    ]);

    $this->actingAs($this->outsider, 'sanctum')
        ->deleteJson("/api/sessions/{$this->session->id}")
        ->assertForbidden();
});

it('forbids outsiders from editing or removing session cases', function () {
    $sessionCase = sessionCaseFor($this->session, $this->case);
    $url = "/api/sessions/{$this->session->id}/cases/{$sessionCase->id}";

    $this->actingAs($this->outsider, 'sanctum')->patchJson($url, ['status' => 'skipped'])->assertForbidden();
    $this->actingAs($this->outsider, 'sanctum')->deleteJson($url)->assertForbidden();

    expect($sessionCase->fresh()->status)->toBe('pending');
});

it('lets a case owner withdraw their case from a session they do not manage', function () {
    $own = ClinicalCase::factory()->create(['created_by' => $this->outsider->id]);
    $sessionCase = sessionCaseFor($this->session, $own);

    $this->actingAs($this->outsider, 'sanctum')
        ->deleteJson("/api/sessions/{$this->session->id}/cases/{$sessionCase->id}")
        ->assertOk();
});

it('lets the session creator and an admin run the session', function () {
    Role::findOrCreate('admin', 'sanctum');
    app(PermissionRegistrar::class)->forgetCachedPermissions();
    $admin = User::factory()->create();
    $admin->assignRole('admin');

    $this->actingAs($this->owner, 'sanctum')
        ->postJson("/api/sessions/{$this->session->id}/start")
        ->assertOk();
    $this->actingAs($admin, 'sanctum')
        ->postJson("/api/sessions/{$this->session->id}/end")
        ->assertOk();
});
