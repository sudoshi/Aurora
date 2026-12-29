<?php

use App\Models\User;
use Database\Seeders\SuperuserSeeder;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

beforeEach(function () {
    config(['beta.synthetic' => true]);
    Http::fake();
});

it('allows only assigned local sign-in in the isolated application', function () {
    $this->postJson('/api/auth/register', [
        'email' => 'test@aurora.example',
        'name' => 'Synthetic Tester',
    ])->assertForbidden();
    $this->getJson('/api/auth/oidc/redirect')->assertForbidden();
    $this->getJson('/api/auth/oidc/callback')->assertForbidden();
    $this->postJson('/api/auth/oidc/exchange')->assertForbidden();
    $this->getJson('/api/auth/providers')->assertOk();
    expect(User::query()->count())->toBe(0);
    Http::assertNothingSent();
});

it('keeps provider actions off even for the beta operator', function () {
    $this->seed(SuperuserSeeder::class);
    $operator = User::whereEmail('admin@acumenus.net')->firstOrFail();
    $this->actingAs($operator, 'sanctum');
    foreach (['auth-providers/oidc', 'ai-providers/ollama'] as $provider) {
        $this->putJson('/api/admin/'.$provider, [])->assertForbidden();
        foreach (['enable', 'disable', 'test'] as $action) {
            $this->postJson("/api/admin/{$provider}/{$action}")->assertForbidden();
        }
    }
    $this->postJson('/api/admin/ai-providers/ollama/activate')->assertForbidden();
    Http::assertNothingSent();
});

it('requires a first password change before data access or realtime subscriptions', function () {
    $initial = Str::random(28);
    $user = User::factory()->create(['must_change_password' => true, 'password' => $initial]);
    $this->actingAs($user, 'sanctum');
    $this->getJson('/api/auth/user')->assertOk()->assertJsonPath('must_change_password', true);
    $this->getJson('/api/patients')->assertForbidden()->assertJsonPath('must_change_password', true);
    $this->postJson('/broadcasting/auth')->assertForbidden()->assertJsonPath('must_change_password', true);
    $password = Str::random(30);
    $this->postJson('/api/auth/change-password', [
        'current_password' => $initial, 'password' => $password, 'password_confirmation' => $password,
    ])->assertOk()->assertJsonPath('user.must_change_password', false);
    $this->getJson('/api/patients')->assertOk();
    Http::assertNothingSent();
});

it('refuses a suspended tester and permits an assigned tester to leave before changing password', function () {
    $this->actingAs(User::factory()->create(['is_active' => false]), 'sanctum')
        ->getJson('/api/patients')->assertUnauthorized();
    $this->actingAs(User::factory()->create(['must_change_password' => true]), 'sanctum')
        ->postJson('/api/auth/logout')->assertOk();
});
