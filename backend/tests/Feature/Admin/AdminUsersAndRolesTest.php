<?php

use App\Models\User;
use App\Models\UserAuditLog;
use Database\Seeders\SuperuserSeeder;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

beforeEach(function () {
    app(SuperuserSeeder::class)->run();
    $this->admin = User::where('email', 'admin@acumenus.net')->firstOrFail();
    $this->withToken($this->admin->createToken('admin-check')->plainTextToken);
});

it('formats an audit timestamp without confusing account state with recency', function () {
    $user = User::factory()->create(['is_active' => false]);
    $time = now()->subDay()->startOfSecond();
    UserAuditLog::create(['user_id' => $user->id, 'action' => 'phi.access', 'occurred_at' => $time]);
    $this->getJson('/api/admin/users?'.http_build_query(['search' => $user->email, 'sort_by' => 'last_active_at']))
        ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.is_active', false)
        ->assertJsonPath('data.0.last_active_at', $time->toIso8601String());
});

it('loads real role member counts through the same guard used for API calls', function () {
    $roles = $this->getJson('/api/admin/roles')->assertOk()->json();
    expect(collect($roles)->firstWhere('name', 'super-admin')['users_count'])->toBe(1);
    $this->postJson('/api/admin/roles', ['name' => 'beta-observer'])->assertCreated()
        ->assertJsonPath('guard_name', 'sanctum');
});

it('rejects unfulfillable account invitations before writing users in the synthetic beta', function () {
    config(['beta.synthetic' => true]);
    Http::preventStrayRequests();
    $user = ['name' => 'Reviewer', 'email' => 'member@aurora.example'];
    $this->postJson('/api/admin/users', $user)->assertUnprocessable();
    $this->postJson('/api/admin/users', $user + ['send_temp_password' => false])->assertUnprocessable();
    expect(User::whereEmail($user['email'])->exists())->toBeFalse();
    Http::assertNothingSent();
});

it('requires the assigned tester to replace their temporary password in synthetic mode', function () {
    config(['beta.synthetic' => true]);
    Http::fake();
    $this->postJson('/api/admin/users', [
        'name' => 'Tester', 'email' => 'new-tester@aurora.example', 'roles' => ['attending'],
        'password' => 'Qx8-'.Str::random(20), 'send_temp_password' => false,
    ])->assertCreated();
    expect(User::whereEmail('new-tester@aurora.example')->firstOrFail()->must_change_password)->toBeTrue();
    Http::assertNothingSent();
});

it('reserves super-admin assignment and changes for a super-admin', function () {
    $ordinary = User::factory()->create();
    $manager = User::factory()->create();
    $manager->syncRoles(['admin']);
    $this->actingAs($manager, 'sanctum');
    $this->postJson('/api/admin/users', [
        'email' => 'another@aurora.example', 'name' => 'Another', 'roles' => ['super-admin'],
    ])->assertForbidden();
    $this->putJson("/api/admin/users/{$ordinary->id}/roles", ['roles' => ['super-admin']])->assertForbidden();
    $this->putJson("/api/admin/users/{$this->admin->id}", ['name' => 'Another'])->assertForbidden();
    $this->deleteJson("/api/admin/users/{$this->admin->id}")->assertForbidden();
    $this->putJson("/api/admin/users/{$ordinary->id}/roles", ['roles' => ['attending']])->assertOk();
});
