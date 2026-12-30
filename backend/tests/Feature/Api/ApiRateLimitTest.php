<?php

declare(strict_types=1);

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('allows a signed-in account 300 requests a minute unless configured otherwise', function () {
    expect(config('beta.api_rate_limit'))->toBe(300);
    $this->actingAs(User::factory()->create(['must_change_password' => false]), 'sanctum')
        ->getJson('/api/auth/user')
        ->assertHeader('X-RateLimit-Limit', '300');
});

it('answers a throttled request with the time to wait', function () {
    config(['beta.api_rate_limit' => 2]);
    $this->actingAs(User::factory()->create(['must_change_password' => false]), 'sanctum');

    $this->getJson('/api/auth/user');
    $this->getJson('/api/auth/user');
    $this->getJson('/api/auth/user')->assertStatus(429)->assertHeader('Retry-After');
});
