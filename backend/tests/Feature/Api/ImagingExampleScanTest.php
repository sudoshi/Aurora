<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\ImagingStudy;
use App\Models\User;

function exampleScans(): array
{
    return json_decode(file_get_contents(resource_path('imaging/example-scans.json')), true, 16, JSON_THROW_ON_ERROR);
}

function studyPayload($test, string $uid): array
{
    $study = ImagingStudy::create([
        'patient_id' => ClinicalPatient::factory()->create()->id,
        'study_uid' => $uid,
        'modality' => 'CT',
    ]);

    return $test->actingAs(User::factory()->create(['is_active' => true]))
        ->getJson("/api/imaging/studies/{$study->id}")->assertOk()->json('data');
}

it('describes the example scan of a synthetic study without calling it stored', function () {
    config(['beta.synthetic' => true, 'imaging_viewer.enabled' => true]);
    $scan = exampleScans()[0];

    $payload = studyPayload($this, $scan['illustrates']);

    expect($payload['example_scan'])->toBe([
        'study_instance_uid' => $scan['scan'],
        'shows' => $scan['shows'],
        'collection' => $scan['collection'],
        'source_url' => $scan['source'],
        'license' => $scan['license'],
        'license_url' => $scan['license_url'],
    ])->and($payload['status'])->toBe('pending');
});

it('offers no example scan when it could mislead or cannot open', function (bool $synthetic, bool $viewer, bool $listed) {
    config(['beta.synthetic' => $synthetic, 'imaging_viewer.enabled' => $viewer]);

    expect(studyPayload($this, $listed ? exampleScans()[0]['illustrates'] : '2.25.1')['example_scan'])->toBeNull();
})->with([
    'ordinary installation' => [false, true, true],
    'viewer not connected' => [true, false, true],
    'study without an example' => [true, true, false],
]);

it('lists each scan once, for one synthetic study, with its source and licence', function () {
    $scans = exampleScans();

    expect(array_unique(array_column($scans, 'scan')))->toHaveCount(count($scans))
        ->and(array_unique(array_column($scans, 'illustrates')))->toHaveCount(count($scans));
    foreach ($scans as $scan) {
        expect($scan['scan'])->toMatch('/^[0-9]+(\.[0-9]+)*$/')
            ->and($scan['illustrates'])->toStartWith('2.25.')
            ->and($scan['shows'])->not->toBeEmpty()
            ->and($scan['source'])->toStartWith('https://doi.org/')
            ->and($scan['license'])->toStartWith('CC BY ')
            ->and($scan['license_url'])->toStartWith('https://creativecommons.org/licenses/by/')
            ->and($scan['series'])->not->toBeEmpty();
    }
});
