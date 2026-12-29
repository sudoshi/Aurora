<?php

use App\Models\Clinical\GenomicVariant;
use App\Services\Beacon\BeaconService;
use App\Services\Discovery\DiscoveryChannel;
use Database\Factories\DiscoveryConsentEventFactory;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('reports variant existence and count for g_variants', function () {
    DiscoveryConsentEventFactory::optIn(GenomicVariant::factory()->count(2)->create(['gene' => 'TESTGENEX', 'chromosome' => '17', 'position' => 43045712, 'ref_allele' => 'G', 'alt_allele' => 'A']), DiscoveryChannel::BEACON);
    $svc = app(BeaconService::class);

    $hit = $svc->queryGVariants(['referenceName' => '17', 'start' => 43045711, 'referenceBases' => 'G', 'alternateBases' => 'A'], 'count');
    expect($hit['responseSummary']['exists'])->toBeTrue();
    expect($hit['responseSummary']['numTotalResults'])->toBe(2);

    $miss = $svc->queryGVariants(['referenceName' => '17', 'start' => 1, 'referenceBases' => 'C', 'alternateBases' => 'T'], 'boolean');
    expect($miss['responseSummary']['exists'])->toBeFalse();
    expect($miss['responseSummary'])->not->toHaveKey('numTotalResults');
});

it('suppresses cohorts below the k-anonymity threshold', function () {
    config(['services.beacon.k_anonymity' => 5]);
    DiscoveryConsentEventFactory::optIn(GenomicVariant::factory()->count(2)->create(['chromosome' => '13', 'position' => 32339000, 'ref_allele' => 'G', 'alt_allele' => 'A']), DiscoveryChannel::BEACON);
    $svc = app(BeaconService::class);

    $res = $svc->queryGVariants(['referenceName' => '13', 'start' => 32338999, 'referenceBases' => 'G', 'alternateBases' => 'A'], 'count');

    // 2 < 5 — neither existence nor count is disclosed.
    expect($res['responseSummary']['exists'])->toBeFalse();
    expect($res['responseSummary']['numTotalResults'])->toBe(0);
});

it('discloses cohorts at or above the k-anonymity threshold', function () {
    config(['services.beacon.k_anonymity' => 5]);
    DiscoveryConsentEventFactory::optIn(GenomicVariant::factory()->count(5)->create(['chromosome' => '13', 'position' => 32339100, 'ref_allele' => 'C', 'alt_allele' => 'T']), DiscoveryChannel::BEACON);
    $svc = app(BeaconService::class);

    $res = $svc->queryGVariants(['referenceName' => '13', 'start' => 32339099, 'referenceBases' => 'C', 'alternateBases' => 'T'], 'count');

    expect($res['responseSummary']['exists'])->toBeTrue();
    expect($res['responseSummary']['numTotalResults'])->toBe(5);
});

it('builds a spec-shaped info document', function () {
    $info = app(BeaconService::class)->info();
    expect($info['meta']['apiVersion'])->toBe('v2.0.0');
    expect($info['meta']['beaconId'])->toBe(config('services.beacon.id'));
    expect($info['response']['id'])->toBe(config('services.beacon.id'));
    expect($info['response']['name'])->toBe(config('services.beacon.name'));
});
