<?php

use App\Models\AiProviderSetting;
use App\Models\User;
use App\Models\UserAuditLog;
use Database\Seeders\SuperuserSeeder;
use Illuminate\Support\Facades\Cache;
use Spatie\Permission\Models\Role;

beforeEach(function () {
    app(SuperuserSeeder::class)->run();
    $this->actingAs(User::where('email', 'admin@acumenus.net')->firstOrFail(), 'sanctum');
    Cache::flush();
});

it('never returns a stored AI provider key and keeps it when the mask comes back', function () {
    AiProviderSetting::updateOrCreate(['provider_type' => 'openai'], ['display_name' => 'OpenAI', 'model' => 'm', 'settings' => ['api_key' => 'test-value', 'base_url' => 'http://x']]);

    $this->getJson('/api/admin/ai-providers')->assertOk()->assertDontSee('test-value');
    $this->getJson('/api/admin/ai-providers/openai')->assertOk()->assertJsonPath('settings.api_key', '__stored__')->assertJsonPath('settings.base_url', 'http://x');
    $this->putJson('/api/admin/ai-providers/openai', ['settings' => ['api_key' => '__stored__', 'base_url' => 'http://y']])->assertOk()->assertDontSee('test-value');

    expect(AiProviderSetting::where('provider_type', 'openai')->firstOrFail()->settings)->toBe(['api_key' => 'test-value', 'base_url' => 'http://y']);
});

it('records one activity row per person, feature and hour', function () {
    $this->getJson('/api/admin/roles')->assertOk();
    $this->getJson('/api/admin/roles')->assertOk();

    expect(UserAuditLog::where('action', 'api_access')->where('feature', 'admin.roles')->count())->toBe(1);
});

it('protects every seeded role from deletion', function () {
    $role = Role::where('name', 'attending')->firstOrFail();
    $this->deleteJson("/api/admin/roles/{$role->id}")->assertUnprocessable();
    expect(Role::where('name', 'attending')->exists())->toBeTrue();
});
