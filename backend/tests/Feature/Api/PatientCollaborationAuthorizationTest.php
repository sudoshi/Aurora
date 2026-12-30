<?php

use App\Http\Middleware\LogPhiAccess;
use App\Models\CaseDiscussion;
use App\Models\CaseTeamMember;
use App\Models\Clinical\ClinicalPatient;
use App\Models\ClinicalCase;
use App\Models\Decision;
use App\Models\FollowUp;
use App\Models\PatientFlag;
use App\Models\User;
use App\Models\UserAuditLog;
use Illuminate\Routing\Middleware\SubstituteBindings;
use Illuminate\Support\Facades\Route;

beforeEach(function () {
    $this->owner = User::factory()->create();
    $this->outsider = User::factory()->create();
    $this->patient = ClinicalPatient::factory()->create();
    $this->case = ClinicalCase::factory()->create([
        'created_by' => $this->owner->id,
        'patient_id' => $this->patient->id,
        'title' => 'Restricted case title',
        'status' => 'active',
    ]);
    $this->decision = Decision::create([
        'case_id' => $this->case->id,
        'patient_id' => $this->patient->id,
        'proposed_by' => $this->owner->id,
        'decision_type' => 'treatment_recommendation',
        'recommendation' => 'Restricted recommendation',
        'status' => 'proposed',
    ]);
    FollowUp::create([
        'decision_id' => $this->decision->id,
        'patient_id' => $this->patient->id,
        'title' => 'Restricted follow-up',
        'status' => 'pending',
    ]);
    CaseDiscussion::create([
        'case_id' => $this->case->id,
        'patient_id' => $this->patient->id,
        'user_id' => $this->owner->id,
        'content' => 'Restricted discussion',
    ]);
});

it('omits case-scoped collaboration content for users without case access', function () {
    $body = $this->actingAs($this->outsider, 'sanctum')
        ->getJson("/api/patients/{$this->patient->id}/collaboration")
        ->assertOk()
        ->assertJsonCount(0, 'data.decisions')
        ->assertJsonCount(0, 'data.follow_ups')
        ->assertJsonCount(0, 'data.discussions')
        ->getContent();

    expect($body)->not->toContain('Restricted');
});

it('omits case-scoped decisions from the patient decision list for outsiders', function () {
    $this->actingAs($this->outsider, 'sanctum')
        ->getJson("/api/patients/{$this->patient->id}/decisions")
        ->assertOk()
        ->assertJsonCount(0, 'data');
});

it('returns case-scoped collaboration content to case team members', function () {
    $member = User::factory()->create();
    CaseTeamMember::create(['case_id' => $this->case->id, 'user_id' => $member->id, 'role' => 'reviewer', 'invited_at' => now()]);

    foreach ([$this->owner, $member] as $user) {
        $this->actingAs($user, 'sanctum')
            ->getJson("/api/patients/{$this->patient->id}/collaboration")
            ->assertOk()
            ->assertJsonCount(1, 'data.decisions')
            ->assertJsonCount(1, 'data.follow_ups')
            ->assertJsonCount(1, 'data.discussions');
        $this->actingAs($user, 'sanctum')
            ->getJson("/api/patients/{$this->patient->id}/decisions")
            ->assertOk()
            ->assertJsonCount(1, 'data');
    }
});

it('scopes the decision dashboard to accessible cases', function () {
    $outsider = $this->actingAs($this->outsider, 'sanctum')->getJson('/api/decisions/dashboard')->assertOk();
    expect($outsider->getContent())->not->toContain('Restricted');

    $owner = $this->actingAs($this->owner, 'sanctum')->getJson('/api/decisions/dashboard')->assertOk();
    expect($owner->getContent())->toContain('Restricted recommendation');
});

it('scopes dashboard recent cases to accessible cases', function () {
    $this->actingAs($this->outsider, 'sanctum')
        ->getJson('/api/dashboard/stats')
        ->assertOk()
        ->assertJsonCount(0, 'data.recent_cases');

    $this->actingAs($this->owner, 'sanctum')
        ->getJson('/api/dashboard/stats')
        ->assertOk()
        ->assertJsonPath('data.recent_cases.0.title', 'Restricted case title');
});

it('audits model-bound routes by key without copying record content', function () {
    Route::middleware(['auth:sanctum', SubstituteBindings::class, LogPhiAccess::class.':cases'])
        ->get('/api/_test/cases/{clinicalCase}', fn (ClinicalCase $clinicalCase) => ['id' => $clinicalCase->id]);

    $this->actingAs($this->owner, 'sanctum')
        ->getJson("/api/_test/cases/{$this->case->id}")
        ->assertOk();

    $log = UserAuditLog::where('user_id', $this->owner->id)->where('feature', 'cases')->sole();

    expect((string) $log->metadata['route_params']['clinicalCase'])->toBe((string) $this->case->id);
    expect(json_encode($log->metadata))->not->toContain('Restricted');
});

it('returns every open flag, so an old critical flag is not hidden by newer ones', function () {
    PatientFlag::create(['patient_id' => $this->patient->id, 'flagged_by' => $this->owner->id, 'domain' => 'general',
        'record_ref' => 'patient:1', 'severity' => 'critical', 'title' => 'Oldest critical flag'])
        ->forceFill(['created_at' => now()->subYear()])->save();
    foreach (range(1, 12) as $n) {
        PatientFlag::create(['patient_id' => $this->patient->id, 'flagged_by' => $this->owner->id, 'domain' => 'general',
            'record_ref' => "patient:{$n}", 'severity' => 'informational', 'title' => "Newer flag {$n}"]);
    }

    $flags = $this->actingAs($this->owner, 'sanctum')
        ->getJson("/api/patients/{$this->patient->id}/collaboration")
        ->assertOk()
        ->json('data.flags');
    expect($flags)->toHaveCount(13)->and(array_column($flags, 'title'))->toContain('Oldest critical flag');
});
