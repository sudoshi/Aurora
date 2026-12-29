<?php

use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

it('round trips only editable profile fields across the settings and signed-in user endpoints', function () {
    $user = User::factory()->create();
    $profile = [
        'name' => 'Beta Reviewer',
        'phone_number' => '555 0101',
        'job_title' => 'Researcher',
        'department' => 'Informatics',
        'organization' => 'Synthetic Test Clinic',
        'bio' => 'Reviewing demo cases.',
    ];
    $this->actingAs($user, 'sanctum')
        ->putJson('/api/user/profile', $profile + ['email' => 'other@example.org', 'is_active' => false])
        ->assertOk()->assertJson(['user' => $profile])
        ->assertJsonPath('user.email', $user->email)
        ->assertJsonPath('user.is_active', true);
    $this->actingAs($user->fresh(), 'sanctum')->getJson('/api/auth/user')
        ->assertOk()->assertJson($profile)->assertJsonPath('phone', '555 0101');
    expect($user->fresh()->toArray())->not->toHaveKeys(['bio', 'notification_settings']);
    $this->putJson('/api/user/profile', ['name' => ''])->assertUnprocessable();
});

it('persists opt-in preferences separately for each user without sending notifications', function () {
    $user = User::factory()->create(['phone' => null]);
    $endpoint = '/api/user/notification-preferences';
    $defaults = $this->actingAs($user, 'sanctum')->getJson($endpoint)
        ->assertOk()->assertJsonPath('notification_email', false)
        ->assertJsonPath('notification_sms', false)->json();
    $settings = $defaults;
    $settings['notification_sms'] = true;
    $this->putJson($endpoint, $settings)->assertUnprocessable()->assertJsonValidationErrors('phone_number');
    $settings['phone_number'] = '555 0102';
    $settings['notification_preferences']['daily_digest_mode'] = 'alerts_only';
    $settings['notification_preferences']['analysis_completed'] = false;
    $this->putJson($endpoint, $settings)->assertOk()->assertExactJson($settings);
    $this->actingAs($user->fresh(), 'sanctum')->getJson($endpoint)->assertExactJson($settings);
    $this->actingAs(User::factory()->create(['phone' => null]), 'sanctum')
        ->getJson($endpoint)->assertExactJson($defaults);
});

it('supports replacing and removing profile photos and rejects non-images', function () {
    $disk = Storage::fake('public');
    $user = User::factory()->create();
    $endpoint = '/api/user/avatar';
    $this->actingAs($user, 'sanctum')->postJson($endpoint, [
        'avatar' => UploadedFile::fake()->create('report.pdf', 45, 'application/pdf'),
    ])->assertUnprocessable();

    // A small real PNG fixture also works on the PHP image without ext-gd.
    $image = fn () => UploadedFile::fake()->createWithContent('avatar.png', base64_decode(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
    ));
    $first = $this->postJson($endpoint, ['avatar' => $image()])->assertOk()->json('avatar');
    $disk->assertExists($first);
    $second = $this->postJson($endpoint, ['avatar' => $image()])->assertOk()->json('avatar');
    $disk->assertMissing($first);
    $disk->assertExists($second);
    expect($user->fresh()->avatar)->toBe($second);
    $this->deleteJson($endpoint)->assertOk();
    $disk->assertMissing($second);
    expect($user->fresh()->avatar)->toBeNull();
});

it('requires a signed-in user for self service', function () {
    $this->getJson('/api/user/notification-preferences')->assertUnauthorized();
    $this->putJson('/api/user/profile')->assertUnauthorized();
    $this->deleteJson('/api/user/avatar')->assertUnauthorized();
});
