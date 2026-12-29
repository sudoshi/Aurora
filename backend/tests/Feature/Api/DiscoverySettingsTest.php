<?php

use App\Models\DiagnosticOdyssey;
use App\Models\MmePeer;
use App\Models\User;
use Illuminate\Support\Facades\Http;

it('keeps all exchanges offline in synthetic beta or when integrations are disabled', function (bool $synthetic) {
    Http::fake();
    config([
        'beta.synthetic' => $synthetic,
        'services.beacon.enabled' => $synthetic,
        'services.mme.enabled' => $synthetic,
    ]);
    $this->getJson('/api/beacon/info')->assertNotFound();
    $this->getJson('/api/beacon/g_variants?referenceName=7')->assertNotFound();
    $this->postJson('/api/mme/v1/match')->assertNotFound();
    $odyssey = DiagnosticOdyssey::factory()->create();
    $this->actingAs(User::factory()->create(), 'sanctum')
        ->postJson("/api/odysseys/{$odyssey->id}/mme-search")->assertNotFound();
    Http::assertNothingSent();
})->with([true, false]);

it('restricts outbound peers to outbound requests', function () {
    $peer = MmePeer::factory()->create(['direction' => 'outbound', 'active' => true]);
    $this->withHeaders(['X-Auth-Token' => $peer->auth_token])
        ->postJson('/api/mme/v1/match', [])->assertUnauthorized();
    expect($peer->refresh()->last_seen_at)->toBeNull();
});
