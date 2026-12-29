<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\GenomicVariant;
use App\Models\DiagnosticOdyssey;
use App\Models\MmeMatch;
use App\Models\MmePeer;
use App\Models\PhenotypeFeature;
use App\Models\User;
use App\Services\Beacon\BeaconService;
use App\Services\Discovery\DiscoveryChannel;
use App\Services\Matchmaker\MmeMatchService;
use App\Services\Matchmaker\MmeOutboundService;
use App\Services\Matchmaker\MmeProfileSerializer;
use App\Services\RareDisease\InvalidPhenopacketException;
use App\Services\RareDisease\PhenopacketImporter;
use Database\Factories\DiscoveryConsentEventFactory;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

$site = ['chromosome' => '13', 'position' => 5000, 'ref_allele' => 'G', 'alt_allele' => 'A'];
$query = ['referenceName' => 'chr13', 'start' => 4999, 'referenceBases' => 'G', 'alternateBases' => 'A'];

it('applies Beacon k-anonymity to patients, not to variant rows', function () use ($site, $query) {
    config(['services.beacon.k_anonymity' => 5]);
    DiscoveryConsentEventFactory::optIn(
        GenomicVariant::factory()->count(6)->create($site + ['patient_id' => ClinicalPatient::factory()->create()->id]),
        DiscoveryChannel::BEACON,
    );

    expect(app(BeaconService::class)->queryGVariants($query, 'count')['responseSummary'])
        ->toBe(['exists' => false, 'numTotalResults' => 0]);
});

it('honours the Beacon assembly and RefSeq sex chromosomes', function () use ($site, $query) {
    config(['services.beacon.k_anonymity' => 1]);
    DiscoveryConsentEventFactory::optIn(GenomicVariant::factory()->create($site + ['genome_build' => 'GRCh37']), DiscoveryChannel::BEACON);
    DiscoveryConsentEventFactory::optIn(GenomicVariant::factory()->create(['chromosome' => 'X', 'genome_build' => 'GRCh38'] + $site), DiscoveryChannel::BEACON);
    $exists = fn (array $extra) => app(BeaconService::class)
        ->queryGVariants(array_merge($query, $extra), 'boolean')['responseSummary']['exists'];

    expect($exists(['assemblyId' => 'GRCh38']))->toBeFalse();
    expect($exists(['assemblyId' => 'hg19']))->toBeTrue();
    expect($exists(['assemblyId' => 'nonsense']))->toBeFalse();
    expect($exists(['referenceName' => 'refseq:NC_000023.11']))->toBeTrue();
});

it('rejects malformed Beacon parameters without a server error', function () {
    $this->getJson('/api/beacon/g_variants?referenceName[]=13&start[]=1')->assertOk()
        ->assertJsonPath('responseSummary.exists', false);
});

it('does not score a phenotype the peer reported as absent', function () {
    MmePeer::factory()->create(['auth_token' => 'synthetic-token', 'active' => true]);
    $odyssey = DiscoveryConsentEventFactory::optIn(DiagnosticOdyssey::factory()->create(), DiscoveryChannel::MME);
    PhenotypeFeature::factory()->create(['odyssey_id' => $odyssey->id, 'hpo_id' => 'HP:0001250', 'excluded' => false]);

    $this->withHeaders(['X-Auth-Token' => 'synthetic-token'])->postJson('/api/mme/v1/match', [
        'patient' => ['id' => 'ext', 'features' => [['id' => 'HP:0001250', 'observed' => 'no']]],
    ])->assertOk()->assertJsonPath('results', []);
});

it('shares the true build and zygosity, and never a placeholder gene', function () use ($site) {
    $odyssey = DiscoveryConsentEventFactory::optIn(DiagnosticOdyssey::factory()->create(), DiscoveryChannel::MME);
    GenomicVariant::factory()->create($site + [
        'patient_id' => $odyssey->patient_id, 'gene' => 'TESTGENEX', 'genome_build' => 'GRCh37', 'zygosity' => null,
    ]);
    GenomicVariant::factory()->create($site + ['patient_id' => $odyssey->patient_id, 'gene' => 'UNKNOWN']);
    PhenotypeFeature::factory()->create(['odyssey_id' => $odyssey->id, 'hpo_id' => 'HP:0001250']);

    $features = app(MmeProfileSerializer::class)->serialize($odyssey)['patient']['genomicFeatures'];
    expect($features)->toHaveCount(1);
    expect($features[0]['variant']['assembly'])->toBe('GRCh37');
    expect($features[0])->not->toHaveKey('zygosity');
    expect(app(MmeMatchService::class)->matchAgainstLocal([
        'patient' => ['id' => 'x', 'genomicFeatures' => [['gene' => ['id' => 'unknown']]]],
    ]))->toBe([]);
});

it('stores peer results safely and survives malformed ones', function () {
    MmePeer::factory()->create(['base_url' => 'https://peer.test', 'direction' => 'both', 'active' => true]);
    $odyssey = DiscoveryConsentEventFactory::optIn(DiagnosticOdyssey::factory()->create(), DiscoveryChannel::MME);
    Http::fake(['peer.test/*' => Http::response(['results' => [
        'not-an-object',
        ['score' => ['patient' => 42], 'patient' => ['id' => 'a', 'label' => str_repeat('x', 300),
            'contact' => ['name' => 'Peer', 'href' => 'javascript:alert(1)']]],
        ['score' => ['patient' => 0.5], 'patient' => ['id' => 'b', 'contact' => ['name' => 'Peer', 'href' => 'mailto:peer@example.org']]],
    ]])]);

    expect(app(MmeOutboundService::class)->searchForOdyssey($odyssey))->toBe(2);
    $stored = MmeMatch::where('odyssey_id', $odyssey->id)->orderByDesc('score')->get();
    expect((float) $stored[0]->score)->toBe(1.0);
    expect($stored[0]->matched_contact_href)->toBeNull();
    expect($stored[1]->matched_contact_href)->toBe('mailto:peer@example.org');
});

it('imports a phenopacket completely or not at all', function (mixed $bad) {
    $odyssey = DiscoveryConsentEventFactory::optIn(DiagnosticOdyssey::factory()->create(), DiscoveryChannel::MME);
    $packet = ['phenotypicFeatures' => [['type' => ['id' => 'HP:0001250', 'label' => 'Seizure']], $bad]];

    expect(fn () => (new PhenopacketImporter)->importInto($odyssey, $packet, User::factory()->create()->id))
        ->toThrow(InvalidPhenopacketException::class);
    expect($odyssey->phenotypeFeatures()->count())->toBe(0);
})->with([
    'bad term id' => [['type' => ['id' => 'seizure']]],
    'not an object' => ['nope'],
    'non-boolean excluded' => [['type' => ['id' => 'HP:0001251'], 'excluded' => 'false']],
    'bad modifier id' => [['type' => ['id' => 'HP:0001251'], 'severity' => ['id' => ['x']]]],
]);
