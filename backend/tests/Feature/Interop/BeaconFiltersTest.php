<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\GenomicVariant;
use App\Services\Discovery\DiscoveryChannel;
use Database\Factories\DiscoveryConsentEventFactory;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

const BEACON_SITE = '/api/beacon/g_variants?referenceName=13&start=4999&referenceBases=G&alternateBases=A&requestedGranularity=count';

function beaconCohort(int $count, string $sex, string $type = 'SNV'): void
{
    foreach (range(1, $count) as $ignored) {
        DiscoveryConsentEventFactory::optIn(GenomicVariant::factory()->create([
            'patient_id' => ClinicalPatient::factory()->create(['sex' => $sex])->id, 'variant_type' => $type,
            'chromosome' => '13', 'position' => 5000, 'ref_allele' => 'G', 'alt_allele' => 'A',
        ]), DiscoveryChannel::BEACON);
    }
}

it('accepts every filter it declares and applies it', function () {
    config(['services.beacon.k_anonymity' => 1]);
    beaconCohort(3, 'Female');
    beaconCohort(2, 'M', 'indel');

    $terms = $this->getJson('/api/beacon/filtering_terms')->assertOk()->json('response.filteringTerms');
    expect(collect($terms)->pluck('id')->all())->toBe(['NCIT:C16576', 'NCIT:C20197', 'SO:0001483']);
    $counts = collect($terms)->mapWithKeys(fn (array $term) => [
        $term['id'] => $this->getJson(BEACON_SITE.'&filters='.$term['id'])->assertOk()->json('responseSummary.numTotalResults'),
    ]);

    expect($counts->all())->toBe(['NCIT:C16576' => 3, 'NCIT:C20197' => 2, 'SO:0001483' => 3]);
    $this->getJson(BEACON_SITE.'&filters=NCIT:C20197,SO:0001483')->assertJsonPath('responseSummary.numTotalResults', 0);
});

it('refuses undeclared filters instead of returning an unfiltered answer', function (string $filters) {
    beaconCohort(1, 'Female');
    $this->getJson(BEACON_SITE.$filters)->assertStatus(400)
        ->assertJsonPath('error.errorCode', 400)->assertJsonMissingPath('responseSummary');
})->with(['&filters=HP:0001250', '&filters=NCIT:C16576,nonsense', '&filters[][id]=NCIT:C16576']);

it('does not let filters reveal a small group by subtraction', function () {
    config(['services.beacon.k_anonymity' => 5]);
    beaconCohort(5, 'Female');
    beaconCohort(1, 'Male');

    $this->getJson(BEACON_SITE)->assertJsonPath('responseSummary.numTotalResults', 5);
    $this->getJson(BEACON_SITE.'&filters=NCIT:C16576')->assertJsonPath('responseSummary.numTotalResults', 5);
    $this->getJson(BEACON_SITE.'&filters=NCIT:C20197')
        ->assertJsonPath('responseSummary', ['exists' => false, 'numTotalResults' => 0]);
});
