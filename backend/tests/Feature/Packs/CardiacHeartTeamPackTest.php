<?php

use App\Models\CaseTemplate;
use App\Models\Clinical\ClinicalPatient;
use App\Models\ClinicalCase;
use App\Models\Decision;
use App\Models\PatientTask;
use App\Models\Session;
use App\Models\User;
use App\Services\Packs\CardiacHeartTeamPack;
use Database\Seeders\CardiacDemoSeeder;
use Database\Seeders\SpecialtyTemplateSeeder;

beforeEach(function () {
    config(['beta.synthetic' => true]);
    $this->owner = User::factory()->create(['email' => 'admin@acumenus.net']);
    $this->reviewer = User::factory()->create(['email' => 'reviewer@aurora.example']);
    $this->pack = app(CardiacHeartTeamPack::class);
    $this->seedDemo = fn () => app()->call([app(CardiacDemoSeeder::class), 'run']);
});

it('is opt-in and refuses to run outside a synthetic database', function () {
    (new SpecialtyTemplateSeeder)->run();
    expect(CaseTemplate::where('slug', CardiacHeartTeamPack::SLUG)->exists())->toBeFalse();

    config(['beta.synthetic' => false]);
    expect($this->seedDemo)->toThrow(RuntimeException::class);
    expect(CaseTemplate::where('slug', CardiacHeartTeamPack::SLUG)->exists())->toBeFalse();
    expect(ClinicalPatient::count())->toBe(0);
});

it('keeps demo users\' changes when the seeder runs again', function () {
    ($this->seedDemo)();
    ClinicalCase::sole()->update(['summary' => 'Edited by a demo user']);
    PatientTask::first()->update(['status' => 'completed']);
    CaseTemplate::where('slug', CardiacHeartTeamPack::SLUG)->update(['is_active' => false]);

    ($this->seedDemo)();

    expect(ClinicalCase::sole()->summary)->toBe('Edited by a demo user');
    expect(PatientTask::where('status', 'completed')->count())->toBe(1);
    expect(CaseTemplate::where('slug', CardiacHeartTeamPack::SLUG)->sole()->is_active)->toBeFalse();
    expect([ClinicalPatient::count(), Session::count(), PatientTask::count()])->toBe([1, 1, 6]);
});

it('follows a case from the agenda to follow-up through the existing API', function () {
    ($this->seedDemo)();
    $case = ClinicalCase::sole();
    $session = Session::sole();
    expect($case->state)->toBe('heart_team_review');
    expect($case->summary)->toContain('NYHA class: II; Aortic valve area (cm²): 0.8;', 'History of heart failure: unknown;');
    // The demo must not arrive with a decision already made for the team.
    expect(Decision::count())->toBe(0);

    $this->actingAs($this->reviewer);
    $board = collect($this->getJson('/api/case-templates?active=1')->assertOk()->json('data'))->firstWhere('slug', CardiacHeartTeamPack::SLUG);
    expect($board['agenda'])->toHaveCount(6);
    $this->getJson("/api/cases/{$case->id}")->assertOk()->assertJsonPath('data.structured_data.sts_prom_percent', '3.1');
    $this->getJson("/api/sessions/{$session->id}")->assertOk()->assertJsonPath('data.session_cases.0.clinical_case.id', $case->id);

    // Every imaging reference leads to a study of this patient.
    $notes = $this->getJson("/api/cases/{$case->id}/annotations")->assertOk()->json('data');
    $studies = $case->patient->imagingStudies()->pluck('id')->map(fn ($id) => "imaging:{$id}")->sort()->values()->all();
    expect(collect($notes)->pluck('record_ref')->sort()->values()->all())->toBe($studies);
    $tasks = $this->getJson("/api/patients/{$case->patient_id}/tasks")->assertOk()->assertJsonCount(6, 'data')->json('data');
    expect(collect($tasks)->pluck('record_ref')->filter()->sort()->values()->all())->toBe($studies);
    $this->patchJson("/api/tasks/{$tasks[0]['id']}", ['status' => 'completed'])->assertOk();

    $this->actingAs($this->owner)->postJson("/api/sessions/{$session->id}/start")->assertOk();
    foreach ($board['decision_types'] as $type) {
        $this->postJson("/api/cases/{$case->id}/decisions", ['decision_type' => $type, 'recommendation' => 'Entered by the test user'])->assertCreated();
    }
    $decision = $this->postJson("/api/cases/{$case->id}/decisions", [
        'session_id' => $session->id, 'decision_type' => 'treatment_recommendation',
        'recommendation' => 'Team choice entered by the test user', 'rationale' => 'Reason entered by the test user',
    ])->assertCreated()->json('data');
    $this->actingAs($this->reviewer)->postJson("/api/decisions/{$decision['id']}/vote", ['vote' => 'agree'])->assertOk();
    $this->actingAs($this->owner)->postJson("/api/decisions/{$decision['id']}/finalize", ['status' => 'approved'])->assertOk();
    $followUp = $this->postJson("/api/decisions/{$decision['id']}/follow-ups", [
        'title' => 'Follow-up visit', 'assigned_to' => $this->reviewer->id, 'due_date' => now()->addDays(30)->toDateString(),
    ])->assertCreated()->json('data');
    $this->postJson("/api/sessions/{$session->id}/end")->assertOk();

    foreach (['procedure_planning', 'procedure', 'recovery', 'follow_up'] as $state) {
        $this->pack->advance($case, $state);
    }
    $this->getJson("/api/patients/{$case->patient_id}/collaboration")->assertOk()->assertJsonPath('data.follow_ups.0.id', $followUp['id']);
    $this->patchJson("/api/follow-ups/{$followUp['id']}", ['status' => 'completed'])->assertOk();
    $this->pack->advance($case, 'closed');
    $this->patchJson("/api/cases/{$case->id}", ['status' => 'closed'])->assertOk()->assertJsonPath('data.state', 'closed');

    $outsider = User::factory()->create();
    $this->actingAs($outsider)->getJson("/api/cases/{$case->id}")->assertForbidden();
});

it('starts a new case at referral and warns about the missing question', function () {
    $board = $this->pack->install();
    $response = $this->actingAs($this->owner)->postJson('/api/cases', [
        'title' => 'New referral', 'specialty' => $board->specialty, 'case_type' => $board->case_type,
        'template_id' => $board->id, 'structured_data' => ['nyha_class' => 'III'],
    ])->assertCreated();

    expect($response->json('data.state'))->toBe('referred');
    expect(json_encode($response->json()))->toContain('referral_question');
});

it('reads entered text as typed values and reports what it cannot read', function () {
    $case = new ClinicalCase(['structured_data' => [
        'aortic_valve_area_cm2' => ' 0.8 ', 'nyha_class' => 'II', 'home_oxygen' => 'unknown', 'lvef_percent' => '',
        'mean_gradient_mmhg' => '44 mmHg', 'insulin_therapy' => 'maybe', 'hemoglobin_g_dl' => '1e999', 'other' => 'ignored',
    ]]);

    expect($this->pack->typedInputs($case))->toBe([
        'values' => ['nyha_class' => 'II', 'aortic_valve_area_cm2' => 0.8, 'home_oxygen' => 'unknown'],
        'invalid' => ['mean_gradient_mmhg', 'insulin_therapy', 'hemoglobin_g_dl'],
    ]);
});

it('allows only the board\'s own steps', function () {
    $board = $this->pack->install();
    $make = fn (?int $template, ?string $state) => ClinicalCase::factory()->create([
        'template_id' => $template, 'state' => $state, 'status' => 'active',
    ]);
    $steps = $board->state_machine;

    // Every state can be reached from the start, and only "closed" is final.
    $reached = [$steps['initial']];
    for ($i = 0; $i < count($reached); $i++) {
        foreach ($steps['transitions'] as $step) {
            if ($step['from'] === $reached[$i] && ! in_array($step['to'], $reached, true)) {
                $reached[] = $step['to'];
            }
        }
    }
    expect($reached)->toEqualCanonicalizing($steps['states']);
    expect(array_values(array_diff($steps['states'], array_column($steps['transitions'], 'from'))))->toBe(['closed']);

    expect(fn () => $this->pack->advance($make($board->id, 'referred'), 'procedure'))->toThrow(InvalidArgumentException::class, 'cannot move');
    expect(fn () => $this->pack->advance($make(null, null), 'workup'))->toThrow(InvalidArgumentException::class, 'does not use');

    $case = $make($board->id, 'referred');
    $stale = ClinicalCase::find($case->id);
    $this->pack->advance($case, 'workup');
    expect(fn () => $this->pack->advance($stale, 'workup'))->toThrow(InvalidArgumentException::class, 'someone else');
});

it('prevents a terminal case from moving even if its board stage has a next step', function (string $status) {
    $case = ClinicalCase::factory()->create([
        'template_id' => $this->pack->install()->id, 'state' => 'referred', 'status' => $status,
    ]);
    expect(fn () => $this->pack->advance($case, 'workup'))->toThrow(InvalidArgumentException::class, 'cannot move');
    expect($case->refresh()->state)->toBe('referred');
})->with(['closed', 'archived']);
