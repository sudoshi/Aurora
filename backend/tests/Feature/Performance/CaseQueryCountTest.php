<?php

use App\Models\CaseAnnotation;
use App\Models\CaseDiscussion;
use App\Models\CaseTeamMember;
use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\Condition;
use App\Models\ClinicalCase;
use App\Models\DiagnosticOdyssey;
use App\Models\User;

require_once __DIR__.'/queryCounts.php';

beforeEach(function () {
    $this->user = User::factory()->create();
    $this->actingAs($this->user, 'sanctum');
});

function patientWithCondition(): ClinicalPatient
{
    $patient = ClinicalPatient::factory()->create();
    Condition::create(['patient_id' => $patient->id, 'concept_name' => 'Renal cell carcinoma']);

    return $patient;
}

it('lists cases with a constant number of queries', function () {
    $add = function (int $count): void {
        foreach (range(1, $count) as $ignored) {
            ClinicalCase::factory()->create(['created_by' => $this->user->id, 'patient_id' => patientWithCondition()->id]);
        }
    };
    $add(2);

    expectConstantQueries(fn () => $this->getJson('/api/cases')->assertOk(), fn () => $add(8));

    $this->getJson('/api/cases')->assertJsonCount(10, 'data')
        ->assertJsonPath('data.0.patient.category', 'oncology')
        ->assertJsonMissingPath('data.0.patient.conditions');
});

it('shows a case and its threads with a constant number of queries', function (string $path) {
    $case = ClinicalCase::factory()->create(['created_by' => $this->user->id, 'patient_id' => patientWithCondition()->id]);
    $add = function (int $count) use ($case): void {
        foreach (range(1, $count) as $ignored) {
            $author = User::factory()->create();
            CaseTeamMember::create(['case_id' => $case->id, 'user_id' => $author->id, 'role' => 'reviewer', 'invited_at' => now()]);
            CaseAnnotation::create(['case_id' => $case->id, 'user_id' => $author->id, 'domain' => 'general', 'record_ref' => '1', 'content' => 'Synthetic']);
            $thread = CaseDiscussion::create(['case_id' => $case->id, 'user_id' => $author->id, 'content' => 'Synthetic']);
            CaseDiscussion::create(['case_id' => $case->id, 'user_id' => $author->id, 'parent_id' => $thread->id, 'content' => 'Synthetic']);
        }
    };
    $add(2);

    expectConstantQueries(fn () => $this->getJson("/api/cases/{$case->id}{$path}")->assertOk(), fn () => $add(6));
})->with(['', '/discussions', '/annotations']);

it('lists the diagnostic odyssey worklist with a constant number of queries', function () {
    $add = function (int $count): void {
        foreach (range(1, $count) as $ignored) {
            DiagnosticOdyssey::factory()->create(['patient_id' => patientWithCondition()->id]);
        }
    };
    $add(2);
    $url = collect(app('router')->getRoutes())->first(fn ($r) => str_ends_with($r->getActionName(), 'DiagnosticOdysseyController@worklist'))->uri();

    expectConstantQueries(fn () => $this->getJson($url)->assertOk(), fn () => $add(8));

    $this->getJson($url)->assertJsonPath('data.0.patient.category', 'oncology')->assertJsonMissingPath('data.0.patient.conditions');
});
