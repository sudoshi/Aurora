<?php

use App\Models\CaseTeamMember;
use App\Models\ClinicalCase;
use App\Models\User;

beforeEach(function () {
    $this->owner = User::factory()->create(['name' => 'Tester Creator']);
    $this->case = ClinicalCase::factory()->create(['created_by' => $this->owner->id, 'status' => 'active']);
    $this->member = User::factory()->create(['name' => 'Tester Member']);
    CaseTeamMember::create([
        'case_id' => $this->case->id, 'user_id' => $this->member->id, 'role' => 'reviewer', 'invited_at' => now(),
    ]);
    $this->team = "/api/cases/{$this->case->id}/team";
    $this->lookup = "$this->team/candidates";
});

it('shows only eligible names to people who can manage this case', function () {
    $available = User::factory()->create(['name' => 'Tester Example']);
    User::factory()->create(['name' => 'Tester Inactive', 'is_active' => false]);
    User::factory()->create(['name' => 'Different name', 'email' => 'tester@unrelated.example']);
    $url = "$this->lookup?q=TeSTer";
    $this->getJson($url)->assertUnauthorized();
    $this->actingAs($available, 'sanctum')->getJson($url)->assertForbidden();
    foreach ([$this->owner, $this->member] as $manager) {
        $results = $this->actingAs($manager, 'sanctum')->getJson($url)->assertOk()->json('data');
        expect($results)->toBe([['id' => $available->id, 'name' => 'Tester Example']]);
    }
});

it('limits name results and treats SQL wildcard characters literally', function () {
    $this->actingAs($this->owner, 'sanctum');
    foreach (['', 'a', '  ', str_repeat('x', 81)] as $value) {
        $this->getJson($this->lookup.'?q='.rawurlencode($value))->assertUnprocessable();
    }
    User::factory()->count(17)->create(['name' => 'Other tester']);
    $special = User::factory()->create(['name' => 'Other_test%']);
    $this->getJson($this->lookup.'?q=other')->assertOk()->assertJsonCount(15, 'data');
    $this->getJson($this->lookup.'?q=other_test%25')->assertOk()->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $special->id);
});

it('removes assigned names from results and checks active status again on submit', function () {
    $this->actingAs($this->owner, 'sanctum');
    $person = User::factory()->create(['name' => 'Unique tester']);
    $payload = ['user_id' => $person->id, 'role' => 'reviewer'];
    $url = $this->lookup.'?q=unique';
    $this->getJson($url)->assertOk()->assertJsonCount(1, 'data');
    $person->update(['is_active' => false]);
    $this->postJson($this->team, $payload)->assertUnprocessable();
    $person->update(['is_active' => true]);
    $this->postJson($this->team, $payload)->assertCreated();
    $this->postJson($this->team, $payload)->assertConflict();
    $this->getJson($url)->assertOk()->assertJsonCount(0, 'data');
    $this->deleteJson("$this->team/{$person->id}")->assertOk();
    $this->getJson($url)->assertOk()->assertJsonCount(1, 'data');
});
