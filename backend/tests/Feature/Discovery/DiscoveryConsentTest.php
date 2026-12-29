<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\GenomicVariant;
use App\Models\DiagnosticOdyssey;
use App\Models\DiscoveryConsentEvent;
use App\Models\MmeMatch;
use App\Models\MmePeer;
use App\Models\PhenotypeFeature;
use App\Models\User;
use App\Services\Beacon\BeaconService;
use App\Services\Discovery\DiscoveryChannel;
use App\Services\Discovery\DiscoveryConsent;
use App\Services\Discovery\DiscoveryOptInRequiredException;
use App\Services\Matchmaker\MmeMatchService;
use App\Services\Matchmaker\MmeOutboundService;
use App\Services\Matchmaker\MmeProfileSerializer;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

beforeEach(function () {
    config(['services.beacon.k_anonymity' => 1]);
    $this->operator = User::factory()->create(['is_active' => true]);
    $this->odyssey = DiagnosticOdyssey::factory()->create();
    $this->patientId = $this->odyssey->patient_id;
    PhenotypeFeature::factory()->create(['odyssey_id' => $this->odyssey->id, 'hpo_id' => 'HP:0001250', 'excluded' => false]);
    GenomicVariant::factory()->create([
        'patient_id' => $this->patientId, 'chromosome' => '13', 'position' => 5000, 'ref_allele' => 'G', 'alt_allele' => 'A',
    ]);
    MmePeer::factory()->create(['base_url' => 'https://peer.test', 'direction' => 'both', 'active' => true]);
    Http::preventStrayRequests();
    Http::fake(['peer.test/*' => Http::response(['results' => []])]);

    $this->consent = app(DiscoveryConsent::class);
    $this->grant = fn (DiscoveryChannel $channel) => $this->consent
        ->grant($this->patientId, $channel, $this->operator, 'synthetic-v1', now()->addMonth());
});

/** @return array{beacon: bool, inbound: bool, outbound: bool} what each path shares about the patient */
function discoverable(): array
{
    $sent = Http::recorded()->count();
    try {
        app(MmeOutboundService::class)->searchForOdyssey(test()->odyssey);
    } catch (DiscoveryOptInRequiredException) {
    }

    return [
        'beacon' => app(BeaconService::class)->queryGVariants(['referenceName' => '13', 'start' => 4999], 'boolean')['responseSummary']['exists'],
        'inbound' => app(MmeMatchService::class)->matchAgainstLocal(['patient' => ['features' => [['id' => 'HP:0001250']]]]) !== [],
        'outbound' => Http::recorded()->count() > $sent,
    ];
}

const NOT_SHARED = ['beacon' => false, 'inbound' => false, 'outbound' => false];
const BEACON_ONLY = ['beacon' => true, 'inbound' => false, 'outbound' => false];
const MME_ONLY = ['beacon' => false, 'inbound' => true, 'outbound' => true];

it('shares nothing by default, even with an active peer', function () {
    expect(discoverable())->toBe(NOT_SHARED);
});

it('keeps the Beacon and MME opt-ins separate', function () {
    ($this->grant)(DiscoveryChannel::BEACON);
    expect(discoverable())->toBe(BEACON_ONLY);

    $this->consent->withdraw($this->patientId, DiscoveryChannel::BEACON, $this->operator);
    ($this->grant)(DiscoveryChannel::MME);
    expect(discoverable())->toBe(MME_ONLY);
});

it('does not extend one patient\'s opt-in to another', function () {
    DiscoveryConsentEvent::factory()->create(['channel' => DiscoveryChannel::BEACON]);
    DiscoveryConsentEvent::factory()->create(['channel' => DiscoveryChannel::MME]);
    expect(discoverable())->toBe(NOT_SHARED);
});

it('stops sharing at the expiry', function (DiscoveryChannel $channel, array $shared) {
    $this->freezeSecond();
    $this->consent->grant($this->patientId, $channel, $this->operator, 'synthetic-v1', now()->addDay());

    $this->travel(86399)->seconds();
    expect(discoverable())->toBe($shared);
    $this->travel(1)->seconds();
    expect(discoverable())->toBe(NOT_SHARED);
})->with([[DiscoveryChannel::BEACON, BEACON_ONLY], [DiscoveryChannel::MME, MME_ONLY]]);

it('stops sharing on withdrawal and resumes only with a new grant', function (DiscoveryChannel $channel, array $shared) {
    ($this->grant)($channel);
    expect(discoverable())->toBe($shared);
    $this->consent->withdraw($this->patientId, $channel, $this->operator);
    expect(discoverable())->toBe(NOT_SHARED);
    ($this->grant)($channel);
    expect(discoverable())->toBe($shared);
    expect(DiscoveryConsentEvent::where('patient_id', $this->patientId)->orderBy('id')->pluck('action')->all())
        ->toBe(['grant', 'withdraw', 'grant']);
})->with([[DiscoveryChannel::BEACON, BEACON_ONLY], [DiscoveryChannel::MME, MME_ONLY]]);

it('does not fall back to an older grant when the latest one expires', function () {
    $this->consent->grant($this->patientId, DiscoveryChannel::BEACON, $this->operator, 'v1', now()->addYear());
    $this->consent->grant($this->patientId, DiscoveryChannel::BEACON, $this->operator, 'v2', now()->addDay());
    $this->travel(2)->days();
    expect(discoverable())->toBe(NOT_SHARED);
});

it('leaves withdrawn patients out of the Beacon group size', function () {
    config(['services.beacon.k_anonymity' => 5]);
    $patients = ClinicalPatient::factory()->count(5)->create();
    foreach ($patients as $patient) {
        GenomicVariant::factory()->create(['patient_id' => $patient->id, 'chromosome' => '14', 'position' => 7000]);
        DiscoveryConsentEvent::factory()->create(['patient_id' => $patient->id]);
    }
    $exists = fn () => app(BeaconService::class)
        ->queryGVariants(['referenceName' => '14', 'start' => 6999], 'boolean')['responseSummary']['exists'];

    expect($exists())->toBeTrue();
    $this->consent->withdraw($patients[0]->id, DiscoveryChannel::BEACON, $this->operator);
    expect($exists())->toBeFalse();
});

it('stops an outgoing search when consent is withdrawn between peers', function () {
    MmePeer::factory()->create(['base_url' => 'https://second.test', 'direction' => 'both', 'active' => true]);
    ($this->grant)(DiscoveryChannel::MME);
    $sent = 0;
    Http::swap(new Factory);
    Http::fake(function () use (&$sent) {
        $sent++;
        $this->consent->withdraw($this->patientId, DiscoveryChannel::MME, $this->operator);

        return Http::response(['results' => []]);
    });

    app(MmeOutboundService::class)->searchForOdyssey($this->odyssey);
    expect($sent)->toBe(1);
});

it('drops an inbound match whose consent is withdrawn while scoring', function () {
    ($this->grant)(DiscoveryChannel::MME);
    $withdrawn = false;
    DB::listen(function ($query) use (&$withdrawn) {
        if (! $withdrawn && str_contains($query->sql, 'select "gene" from')) {
            $withdrawn = true;
            $this->consent->withdraw($this->patientId, DiscoveryChannel::MME, $this->operator);
        }
    });
    $this->spy(MmeProfileSerializer::class);

    expect(app(MmeMatchService::class)->matchAgainstLocal(['patient' => ['features' => [['id' => 'HP:0001250']]]]))->toBe([])
        ->and($withdrawn)->toBeTrue();
});

it('tells the user when an outgoing search is refused', function () {
    $this->actingAs($this->operator, 'sanctum')->postJson("/api/odysseys/{$this->odyssey->id}/mme-search")
        ->assertForbidden()
        ->assertJsonPath('message', 'This patient has no current opt-in for Matchmaker Exchange. Nothing was sent.');
    Http::assertNothingSent();
    expect(MmeMatch::count())->toBe(0);
});

it('records who, when, version and expiry', function () {
    $this->freezeSecond();
    $event = ($this->grant)(DiscoveryChannel::MME)->fresh();

    expect($event->recorded_by)->toBe($this->operator->id)
        ->and($event->recorded_by_email)->toBe($this->operator->email)
        ->and($event->recorded_at->equalTo(now()))->toBeTrue()
        ->and($event->document_version)->toBe('synthetic-v1')
        ->and($event->expires_at->equalTo(now()->addMonth()))->toBeTrue();
});

it('cannot be altered or deleted', function (string $sql) {
    $id = ($this->grant)(DiscoveryChannel::BEACON)->id;
    expect(fn () => DB::transaction(fn () => DB::statement($sql, [$id])))->toThrow(QueryException::class, 'append-only');
    expect(DiscoveryConsentEvent::find($id)->action)->toBe('grant');
})->with([
    'update' => ["UPDATE app.discovery_consent_events SET expires_at = '2099-01-01' WHERE id = ?"],
    'delete' => ['DELETE FROM app.discovery_consent_events WHERE id = ?'],
]);

it('rejects incomplete events in the database itself', function (array $attributes) {
    expect(fn () => DB::transaction(fn () => DiscoveryConsentEvent::factory()->create($attributes)))->toThrow(QueryException::class);
})->with([
    'no version' => [['document_version' => null]],
    'no expiry' => [['expires_at' => null]],
    'already expired' => [['expires_at' => '2000-01-01']],
    'unknown action' => [['action' => 'maybe']],
]);

it('records decisions from the command line', function () {
    $base = ['patient' => $this->patientId, 'channel' => 'mme', '--by' => $this->operator->email];
    $this->artisan('discovery:consent', ['action' => 'status'] + $base)
        ->expectsOutputToContain('NOT SHARED')->expectsOutputToContain('No decision is recorded.')->assertSuccessful();
    $this->artisan('discovery:consent', ['action' => 'grant', '--document-version' => 'v2', '--expires' => now()->addYear()->toDateString()] + $base)
        ->expectsOutputToContain('mme: SHARED')->assertSuccessful();
    expect($this->consent->isGranted($this->patientId, DiscoveryChannel::MME))->toBeTrue()
        ->and($this->consent->isGranted($this->patientId, DiscoveryChannel::BEACON))->toBeFalse();
    $this->artisan('discovery:consent', ['action' => 'withdraw'] + $base)->expectsOutputToContain('NOT SHARED')->assertSuccessful();
    expect($this->consent->isGranted($this->patientId, DiscoveryChannel::MME))->toBeFalse();
});

it('records nothing when a command is incomplete or wrong', function (array $change) {
    $this->artisan('discovery:consent', $change + [
        'action' => 'grant', 'patient' => $this->patientId, 'channel' => 'beacon', '--by' => $this->operator->email,
        '--document-version' => 'v1', '--expires' => now()->addYear()->toDateString(),
    ])->expectsOutputToContain('Nothing was recorded.')->assertFailed();
    expect(DiscoveryConsentEvent::count())->toBe(0);
})->with([
    'no recorder' => [['--by' => null]],
    'unknown recorder' => [['--by' => 'nobody@example.org']],
    'no version' => [['--document-version' => ' ']],
    'no expiry' => [['--expires' => null]],
    'impossible date' => [['--expires' => '2099-02-31']],
    'past date' => [['--expires' => '2001-01-01']],
    'both channels' => [['channel' => 'all']],
    'unknown patient' => [['patient' => 999999999]],
    'patient that is not a number' => [['patient' => '12abc']],
    'unknown action' => [['action' => 'allow']],
]);

it('does not accept an inactive recorder', function () {
    $this->operator->update(['is_active' => false]);
    expect(fn () => ($this->grant)(DiscoveryChannel::BEACON))->toThrow(InvalidArgumentException::class, 'active');
});

it('never lowers the Beacon group size below 5 outside tests', function (mixed $configured, string $environment, int $expected) {
    config(['services.beacon.k_anonymity' => $configured]);
    $this->app['env'] = $environment;
    $minimum = (fn () => $this->minimumGroup())->call(app(BeaconService::class));
    $this->app['env'] = 'testing';
    expect($minimum)->toBe($expected);
})->with([
    'k=1 in tests' => [1, 'testing', 1],
    'blank in tests' => ['', 'testing', 5],
    'k=1 in production' => [1, 'production', 5],
    'k=1 locally' => [1, 'local', 5],
    'blank' => ['', 'production', 5],
    'missing' => [null, 'production', 5],
    'zero' => [0, 'production', 5],
    'negative' => [-3, 'production', 5],
    'not a number' => ['five', 'production', 5],
    'higher' => [20, 'production', 20],
]);
