<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\ClinicalCase;
use App\Models\Session;
use App\Models\User;
use App\Models\UserAuditLog;

it('interleaves authorized matches without serializing other clinical details', function () {
    $user = User::factory()->create();
    $patient = ClinicalPatient::factory()->create(['first_name' => 'Sample', 'last_name' => 'Alpha', 'mrn' => 'TEST-007']);
    ClinicalPatient::factory()->create(['first_name' => 'Sample', 'last_name' => 'Gamma']);
    ClinicalPatient::factory()->create(['first_name' => 'Sample', 'last_name' => 'Hidden', 'source_type' => 'tcia']);
    $case = ClinicalCase::factory()->create(['created_by' => $user->id, 'title' => 'Sample review']);
    ClinicalCase::factory()->create(['created_by' => $user->id, 'title' => 'Unrelated']);
    ClinicalCase::factory()->create(['title' => 'Sample private']);
    $session = Session::factory()->create(['title' => 'Sample agenda']);
    $this->getJson('/api/search?q=sample')->assertUnauthorized();
    $this->actingAs($user, 'sanctum')->getJson('/api/search?q=sAmple&limit=3')->assertOk()
        ->assertJsonCount(3, 'data.results')
        ->assertJsonPath('data.results.0.url', "/profiles/{$patient->id}")
        ->assertJsonPath('data.results.1.url', "/cases/{$case->id}")
        ->assertJsonPath('data.results.2.url', "/sessions/{$session->id}")
        ->assertDontSee('TEST-007');
    $this->getJson('/api/search?q=sample')->assertJsonCount(4, 'data.results')
        ->assertDontSee('Sample private')->assertDontSee('Hidden')->assertDontSee('Unrelated');
    $this->getJson('/api/search?q=TEST-007')->assertJsonCount(1, 'data.results')
        ->assertJsonPath('data.results.0.title', 'Sample Alpha');
    $log = UserAuditLog::where('feature', 'search')->latest('id')->firstOrFail();
    expect($log->action)->toBe('phi.access')
        ->and(json_encode($log->metadata))->not->toContain('TEST-007');
});

it('treats search terms literally, requires two characters and caps limits', function () {
    $this->actingAs(User::factory()->create(), 'sanctum');
    Session::factory()->create(['title' => 'Review Status']);
    $this->getJson('/api/search?q=%25_')->assertOk()->assertJsonCount(0, 'data.results');
    $this->getJson('/api/search?q=S')->assertUnprocessable();
    $this->getJson('/api/search?q=Status&limit=21')->assertUnprocessable();
});
