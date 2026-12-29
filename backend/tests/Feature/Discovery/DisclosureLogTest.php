<?php

use App\Models\Clinical\GenomicVariant;
use App\Models\DiagnosticOdyssey;
use App\Models\DiscoveryDisclosure;
use App\Models\MmeMatch;
use App\Models\MmePeer;
use App\Models\PhenotypeFeature;
use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\Beacon\BeaconService;
use App\Services\Discovery\DisclosureLog;
use App\Services\Discovery\DisclosureNotRecordedException;
use App\Services\Discovery\DiscoveryChannel;
use App\Services\Discovery\DiscoveryConsent;
use App\Services\Matchmaker\MmeMatchService;
use App\Services\Matchmaker\MmeOutboundService;
use Database\Factories\DiscoveryConsentEventFactory;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

beforeEach(function () {
    config(['services.mme.enabled' => true, 'services.beacon.enabled' => true, 'services.beacon.k_anonymity' => 1, 'beta.synthetic' => false]);
    $this->odyssey = DiagnosticOdyssey::factory()->create();
    PhenotypeFeature::factory()->create(['odyssey_id' => $this->odyssey->id, 'hpo_id' => 'HP:0001250', 'excluded' => false]);
    GenomicVariant::factory()->create(['patient_id' => $this->odyssey->patient_id, 'chromosome' => '13', 'position' => 5000]);
    foreach (DiscoveryChannel::cases() as $channel) {
        DiscoveryConsentEventFactory::optIn($this->odyssey, $channel);
    }
    $this->peer = MmePeer::factory()->create([
        'name' => 'First peer', 'base_url' => 'https://first.test', 'auth_token' => 'synthetic-token', 'contact_email' => 'first@example.org',
    ]);
    $this->operator = User::factory()->create(['is_active' => true]);
    Http::preventStrayRequests();
    $this->search = fn () => app(MmeOutboundService::class)->searchForOdyssey($this->odyssey);
    $this->ask = fn (string $term = 'HP:0001250') => $this->withHeaders(['X-Auth-Token' => 'synthetic-token'])
        ->postJson('/api/mme/v1/match', ['patient' => ['id' => 'ext', 'features' => [['id' => $term]]]]);
    $this->breakLog = fn () => Schema::rename('app.discovery_disclosures', 'broken_disclosures');
    $this->events = fn () => DiscoveryDisclosure::orderBy('id')->pluck('event')->all();
});

it('commits a record before sending and adds how the peer answered', function (int $status, string $outcome) {
    $before = null;
    Http::fake(function () use ($status, &$before) {
        $before = ($this->events)();

        return Http::response(['results' => []], $status, ['Location' => 'https://elsewhere.test/match']);
    });
    ($this->search)();

    expect($before)->toBe(['sending'])->and(($this->events)())->toBe(['sending', $outcome]);
    expect(DiscoveryDisclosure::distinct()->count('exchange_id'))->toBe(1);
    // A redirect is not followed: the new address would receive the profile without a record.
    Http::assertSentCount(1);
})->with(['accepted' => [200, 'delivered'], 'error' => [500, 'refused'], 'redirect' => [307, 'refused']]);

it('marks a lost connection as unconfirmed and still asks the next peer', function () {
    MmePeer::factory()->create(['base_url' => 'https://second.test']);
    Http::fake(['first.test/*' => Http::failedConnection(), 'second.test/*' => Http::response(['results' => []])]);
    ($this->search)();
    expect(($this->events)())->toBe(['sending', 'unconfirmed', 'sending', 'delivered']);
});

it('sends nothing when the record cannot be written', function () {
    Http::fake();
    ($this->breakLog)();
    expect($this->search)->toThrow(DisclosureNotRecordedException::class);
    Http::assertNothingSent();
});

it('stops before the next peer when the log fails during a search', function () {
    MmePeer::factory()->create(['base_url' => 'https://second.test']);
    $sent = 0;
    Http::fake(function () use (&$sent) {
        $sent++;
        ($this->breakLog)();

        return Http::response(['results' => [['patient' => ['id' => 'remote-1']]]]);
    });

    expect($this->search)->toThrow(DisclosureNotRecordedException::class);
    expect($sent)->toBe(1)->and(MmeMatch::count())->toBe(1);
    expect(DB::table('app.broken_disclosures')->pluck('event')->all())->toBe(['sending']);
});

it('records each case returned to the peer that asked', function () {
    ($this->ask)()->assertOk()->assertJsonCount(1, 'results');
    ($this->ask)('HP:0009999')->assertOk()->assertJsonPath('results', []);

    [$returned, $none] = DiscoveryDisclosure::orderBy('id')->get()->all();
    expect($returned->only(['direction', 'event', 'peer_id', 'patient_id', 'odyssey_id']))->toBe([
        'direction' => 'inbound', 'event' => 'returned', 'peer_id' => $this->peer->id,
        'patient_id' => $this->odyssey->patient_id, 'odyssey_id' => $this->odyssey->id,
    ]);
    expect($none->only(['event', 'peer_id', 'patient_id']))->toBe(['event' => 'no_match', 'peer_id' => $this->peer->id, 'patient_id' => null]);
});

it('answers no peer when the record cannot be written', function () {
    ($this->breakLog)();
    expect(($this->ask)()->assertStatus(503)->getContent())->not->toContain('HP:0001250', 'aurora-odyssey');
    $this->getJson('/api/beacon/g_variants?referenceName=13&start=4999')->assertStatus(503)->assertJsonMissingPath('responseSummary');
});

it('will not answer a caller that is not a known peer', function () {
    expect(fn () => app(MmeMatchService::class)->resultsEnvelope(['patient' => ['features' => [['id' => 'HP:0001250']]]]))
        ->toThrow(DisclosureNotRecordedException::class);
});

it('leaves out and does not record a case withdrawn before the answer is recorded', function () {
    $other = DiscoveryConsentEventFactory::optIn(DiagnosticOdyssey::factory()->create(), DiscoveryChannel::MME);
    app(DiscoveryConsent::class)->withdraw($this->odyssey->patient_id, DiscoveryChannel::MME, $this->operator);

    expect(app(DisclosureLog::class)->returning([$this->odyssey, $other], $this->peer))->toBe([$other->id]);
    expect(app(DisclosureLog::class)->startSending($this->odyssey, $this->peer))->toBeNull();
    expect(DiscoveryDisclosure::pluck('odyssey_id')->all())->toBe([$other->id]);
});

it('records a Beacon answer without a patient or the question', function () {
    $ask = fn (int $start) => app(BeaconService::class)->queryGVariants(['referenceName' => '13', 'start' => $start], 'count');
    $ask(4999);
    $ask(1);
    expect(($this->events)())->toBe(['answered_yes', 'answered_no']);
    expect(DiscoveryDisclosure::whereNotNull('patient_id')->orWhereNotNull('odyssey_id')->orWhereNotNull('peer_id')->count())->toBe(0);
});

it('has no place to store what was shared', function () {
    expect(Schema::getColumnListing('app.discovery_disclosures'))->toEqualCanonicalizing([
        'id', 'exchange_id', 'channel', 'direction', 'event', 'peer_id', 'patient_id', 'odyssey_id', 'occurred_at',
    ]);
});

it('cannot be altered, deleted or lose its peer', function (string $sql) {
    app(DisclosureLog::class)->startSending($this->odyssey, $this->peer);
    expect(fn () => DB::transaction(fn () => DB::statement($sql)))->toThrow(QueryException::class);
    expect(($this->events)())->toBe(['sending']);
})->with([
    'update' => ["UPDATE app.discovery_disclosures SET occurred_at = '2000-01-01'"],
    'delete' => ['DELETE FROM app.discovery_disclosures'],
    'deleting the peer' => ['DELETE FROM app.mme_peers'],
]);

it('rejects repeated or malformed entries in the database itself', function (bool $sameExchange, array $change, string $constraint) {
    $exchange = app(DisclosureLog::class)->startSending($this->odyssey, $this->peer);
    app(DisclosureLog::class)->outcome($exchange, 'delivered', $this->odyssey, $this->peer);
    $entry = DiscoveryDisclosure::latest('id')->first()->replicate()->fill($change);
    if (! $sameExchange) {
        $entry->exchange_id = (string) Str::uuid();
    }

    expect(fn () => DB::transaction(fn () => $entry->save()))->toThrow(QueryException::class, $constraint);
    expect(($this->events)())->toBe(['sending', 'delivered']);
})->with([
    'second outcome' => [true, ['event' => 'refused'], 'discovery_disclosure_once'],
    'second start' => [true, ['event' => 'sending'], 'discovery_disclosure_once'],
    'no patient' => [false, ['patient_id' => null], 'discovery_disclosure_shape'],
    'no peer' => [false, ['peer_id' => null], 'discovery_disclosure_shape'],
    'unknown event' => [false, ['event' => 'maybe'], 'discovery_disclosure_shape'],
    'patient in a Beacon entry' => [false, ['channel' => 'beacon', 'direction' => 'inbound', 'event' => 'answered_yes', 'peer_id' => null], 'discovery_disclosure_shape'],
]);

it('lists who may hold a withdrawn patient\'s profile', function () {
    $this->freezeSecond();
    $second = MmePeer::factory()->create(['name' => 'Second peer', 'base_url' => 'https://second.test']);
    Http::fake(['first.test/*' => Http::response(['results' => []]), 'second.test/*' => Http::failedConnection()]);
    ($this->search)();
    ($this->search)();
    ($this->ask)()->assertOk();
    $second->update(['active' => false]);
    app(DiscoveryConsent::class)->withdraw($this->odyssey->patient_id, DiscoveryChannel::MME, $this->operator);
    $this->operator->assignRole(Role::findOrCreate('admin', 'sanctum'));
    $at = now()->toIso8601String();
    $id = $this->odyssey->id;

    $this->artisan('discovery:disclosures', ['patient' => $this->odyssey->patient_id, '--by' => $this->operator->email])
        ->expectsOutputToContain('NOT SHARED (latest decision: withdraw')
        ->expectsTable(['Peer', 'Name', 'Contact', 'How', 'Times', 'First', 'Last', 'Last outcome', 'Odysseys'], [
            [$this->peer->id, 'First peer', 'first@example.org', 'sent by Aurora', 2, $at, $at, 'delivered', $id],
            [$second->id, 'Second peer (inactive)', $second->contact_email, 'sent by Aurora', 2, $at, $at, 'unconfirmed', $id],
            [$this->peer->id, 'First peer', 'first@example.org', 'returned to a peer request', 1, $at, $at, 'returned', $id],
        ])->assertSuccessful();
    $audit = UserAuditLog::where('feature', 'discovery_disclosures')->sole();
    expect($audit->user_id)->toBe($this->operator->id)->and($audit->metadata['patient_id'])->toBe($this->odyssey->patient_id);
});

it('shows an outcome that was never recorded as unknown', function () {
    app(DisclosureLog::class)->startSending($this->odyssey, $this->peer);
    $this->operator->assignRole(Role::findOrCreate('admin', 'sanctum'));
    $this->artisan('discovery:disclosures', ['patient' => $this->odyssey->patient_id, '--by' => $this->operator->email])
        ->expectsOutputToContain('unknown')->assertSuccessful();
});

it('shows the report only to an active administrator', function (bool $admin, bool $active) {
    if ($admin) {
        $this->operator->assignRole(Role::findOrCreate('admin', 'sanctum'));
    }
    $this->operator->update(['is_active' => $active]);
    $this->artisan('discovery:disclosures', ['patient' => $this->odyssey->patient_id, '--by' => $this->operator->email])
        ->expectsOutputToContain('active Aurora administrator')->assertFailed();
    expect(UserAuditLog::where('feature', 'discovery_disclosures')->count())->toBe(0);
})->with(['not an administrator' => [false, true], 'inactive administrator' => [true, false]]);

it('refuses to roll back while records exist', function () {
    $migration = require database_path('migrations/2026_12_29_210000_create_discovery_disclosures_table.php');
    $exchange = app(DisclosureLog::class)->startSending($this->odyssey, $this->peer);
    expect($exchange)->not->toBeNull();
    expect(fn () => $migration->down())->toThrow(RuntimeException::class, 'holds disclosure records');
    expect(DiscoveryDisclosure::count())->toBe(1);
});
