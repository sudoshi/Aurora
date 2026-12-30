<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\ImagingMeasurement;
use App\Models\Clinical\ImagingResponseAssessment;
use App\Models\Clinical\ImagingStudy;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/*
 * What the software does with recorded measurements, using made-up numbers.
 * Not clinical guidance, and no endorsement of any rule or threshold.
 */

uses(RefreshDatabase::class);

beforeEach(function () {
    Http::preventStrayRequests();
    $this->user = User::factory()->create();
    $this->patient = responsePatient('RESPONSE-1');
});

function responsePatient(string $mrn): ClinicalPatient
{
    return ClinicalPatient::create([
        'mrn' => $mrn, 'first_name' => 'Synthetic', 'last_name' => 'Patient', 'source_type' => 'test', 'source_id' => $mrn,
    ]);
}

/** One study. Each lesion is a size in mm, or an array of column values. */
function responseStudy(ClinicalPatient $patient, ?string $date, array $lesions): ImagingStudy
{
    static $n = 0;
    $study = ImagingStudy::create([
        'patient_id' => $patient->id, 'study_uid' => '1.2.3.response.data.'.++$n, 'modality' => 'CT', 'study_date' => $date,
    ]);

    foreach ($lesions as $lesion) {
        ImagingMeasurement::create(array_merge(
            ['imaging_study_id' => $study->id, 'measurement_type' => 'RECIST', 'target_lesion' => true, 'value_numeric' => 20, 'unit' => 'mm'],
            is_array($lesion) ? $lesion : ['value_numeric' => $lesion],
        ));
    }

    return $study;
}

/** The same comparison through each endpoint that calculates one. */
function responseResults(object $test, ImagingStudy $baseline, ImagingStudy $current): array
{
    $url = "/api/imaging/patients/{$baseline->patient_id}";
    $test->actingAs($test->user, 'sanctum');

    return [
        'list' => $test->getJson("$url/response-assessments")->assertOk()->json('data.0'),
        'patient page' => $test->getJson("/api/patients/{$baseline->patient_id}/imaging/response-assessments")->assertOk()->json('data.0'),
        'preview' => $test->postJson("$url/assess-preview", ['current_study_id' => $current->id])->assertOk()->json('data'),
        'compute' => $test->postJson("$url/compute-response", [
            'current_study_id' => $current->id, 'baseline_study_id' => $baseline->id,
        ])->assertOk()->json('data'),
    ];
}

function expectNotEvaluable(array $result): void
{
    expect($result['response_category'])->toBe('NE')
        ->and($result['rationale'])->toStartWith('Not evaluable: ');

    foreach (['baseline_value', 'nadir_value', 'current_value', 'percent_change_from_baseline',
        'percent_change_from_nadir', 'percent_change', 'baseline_sum_diameters', 'current_sum_diameters'] as $number) {
        expect($result[$number] ?? null)->toBeNull();
    }
}

it('keeps the coded thresholds', function (float $baseline, float $current, string $category, float $change) {
    $results = responseResults(
        $this,
        responseStudy($this->patient, '2026-01-01', [$baseline]),
        responseStudy($this->patient, '2026-03-01', [$current]),
    );

    foreach ($results as $result) {
        expect($result['response_category'])->toBe($category)
            ->and((float) $result['percent_change_from_baseline'])->toBe($change)
            ->and((float) $result['baseline_value'])->toBe($baseline)
            ->and((float) $result['current_value'])->toBe(round($current, 2))
            ->and((float) $result['nadir_value'])->toBe($baseline)
            ->and($result['criteria_type'])->toBe('recist')
            ->and($result['rationale'])->toContain('not assessed');
    }
})->with([
    [100.0, 70.1, 'SD', -29.9],
    [100.0, 70.0, 'PR', -30.0],
    [100.0, 119.9, 'SD', 19.9],
    [100.0, 120.0, 'PD', 20.0],
    [100.0, 0.0, 'CR', -100.0],
    [20.0, 24.9, 'SD', 24.5],
    [20.0, 25.0, 'PD', 25.0],
    'exactly 30% smaller' => [14.0, 9.8, 'PR', -30.0],
    'exactly 20% larger' => [29.0, 34.8, 'PD', 20.0],
    'rounds to 30% without reaching it' => [100.0, 70.004, 'SD', -30.0],
]);

it('is not evaluable when the measurements cannot be compared', function (array $baseline, array $current) {
    $results = responseResults(
        $this,
        responseStudy($this->patient, '2026-01-01', $baseline),
        responseStudy($this->patient, '2026-03-01', $current),
    );

    foreach ($results as $result) {
        expectNotEvaluable($result);
    }
})->with([
    'no follow-up measurements' => [[40], []],
    'only non-target lesions' => [[40], [['target_lesion' => false]]],
    'only model output' => [[40], [['source_type' => 'ai_extraction']]],
    'cm' => [[40], [['value_numeric' => 4, 'unit' => 'cm']]],
    'a volume' => [[['unit' => 'cm3']], [40]],
    'a perpendicular diameter' => [[40], [['measurement_type' => 'perpendicular_diameter']]],
    'a negative size' => [[40], [-1]],
    'an impossible size' => [[40], [100001]],
    'zero baseline, zero now' => [[0], [0]],
    'zero baseline, larger now' => [[0], [40]],
    'a lesion missing now' => [
        [['target_lesion_number' => 1], ['target_lesion_number' => 2]], [['target_lesion_number' => 1]],
    ],
    'a lesion added now' => [
        [['target_lesion_number' => 1]], [['target_lesion_number' => 1], ['target_lesion_number' => 2]],
    ],
    'different numbers' => [[['target_lesion_number' => 1]], [['target_lesion_number' => 2]]],
    'the same number twice' => [
        [['target_lesion_number' => 1], ['target_lesion_number' => 1]],
        [['target_lesion_number' => 1], ['target_lesion_number' => 1]],
    ],
    'two unlabelled lesions' => [[20, 20], [20, 20]],
    'different sites' => [[['body_site' => 'Liver']], [['body_site' => 'Lung']]],
    'one number, different sites' => [
        [['target_lesion_number' => 1, 'body_site' => 'Liver']], [['target_lesion_number' => 1, 'body_site' => 'Lung']],
    ],
    'different sides' => [[['laterality' => 'left']], [['laterality' => 'right']]],
]);

it('is not evaluable when a stored size is not a number', function () {
    responseStudy($this->patient, '2026-01-01', [40]);
    $current = responseStudy($this->patient, '2026-03-01', [20]);
    DB::statement("UPDATE clinical.imaging_measurements SET value_numeric = 'NaN' WHERE imaging_study_id = ?", [$current->id]);

    expectNotEvaluable($this->actingAs($this->user, 'sanctum')
        ->postJson("/api/imaging/patients/{$this->patient->id}/compute-response", ['current_study_id' => $current->id])
        ->assertOk()->json('data'));
});

it('compares lesions that correspond, in any order', function (array $baseline, array $current) {
    $results = responseResults(
        $this,
        responseStudy($this->patient, '2026-01-01', $baseline),
        responseStudy($this->patient, '2026-03-01', $current),
    );

    foreach ($results as $result) {
        expect($result['response_category'])->toBe('SD')
            ->and((float) $result['percent_change_from_baseline'])->toBe(0.0);
    }
})->with([
    'numbered' => [
        [['target_lesion_number' => 1], ['target_lesion_number' => 2, 'value_numeric' => 9]],
        [['target_lesion_number' => 2, 'value_numeric' => 9], ['target_lesion_number' => 1]],
    ],
    'named by type, as in the demo patients' => [
        [['measurement_type' => 'RUL mass'], ['measurement_type' => 'Subcarinal LN']],
        [['measurement_type' => 'subcarinal  LN'], ['measurement_type' => 'RUL mass']],
    ],
    'a name that only repeats the type' => [[20], [['measurement_name' => 'RECIST']]],
    'model output beside a recorded lesion' => [
        [20], [20, ['value_numeric' => 25, 'unit' => 'cm3', 'source_type' => 'ai_extraction']],
    ],
]);

it('does not apply RECIST under another name', function (string $criteria) {
    responseStudy($this->patient, '2026-01-01', [40]);
    $current = responseStudy($this->patient, '2026-03-01', [20]);
    $this->actingAs($this->user, 'sanctum');

    foreach (['assess-preview', 'compute-response'] as $endpoint) {
        $result = $this->postJson("/api/imaging/patients/{$this->patient->id}/$endpoint", [
            'current_study_id' => $current->id, 'criteria_type' => $criteria,
        ])->assertOk()->json('data');

        expectNotEvaluable($result);
        expect($result['criteria_type'])->toBe($criteria);
    }
})->with(['ct_severity', 'deauville', 'rano', 'lugano', 'other']);

it('treats auto and any capitalisation as RECIST', function (string $criteria) {
    responseStudy($this->patient, '2026-01-01', [40]);
    $current = responseStudy($this->patient, '2026-03-01', [20]);

    $this->actingAs($this->user, 'sanctum')
        ->postJson("/api/imaging/patients/{$this->patient->id}/compute-response", [
            'current_study_id' => $current->id, 'criteria_type' => $criteria,
        ])
        ->assertOk()
        ->assertJsonPath('data.criteria_type', 'recist')
        ->assertJsonPath('data.response_category', 'PR');
})->with(['auto', 'RECIST', 'Recist']);

it('needs a current study dated after the baseline', function (?string $baseline, ?string $current) {
    $first = responseStudy($this->patient, $baseline, [40]);
    $second = responseStudy($this->patient, $current, [20]);

    expectNotEvaluable($this->actingAs($this->user, 'sanctum')
        ->postJson("/api/imaging/patients/{$this->patient->id}/compute-response", [
            'current_study_id' => $second->id, 'baseline_study_id' => $first->id,
        ])->assertOk()->json('data'));
})->with([
    'earlier' => ['2026-03-01', '2026-01-01'],
    'same day' => ['2026-03-01', '2026-03-01'],
    'undated' => ['2026-03-01', null],
    'undated baseline' => [null, '2026-03-01'],
]);

it('previews the first study as not evaluable', function () {
    $study = responseStudy($this->patient, '2026-01-01', [40]);

    expectNotEvaluable($this->actingAs($this->user, 'sanctum')
        ->postJson("/api/imaging/patients/{$this->patient->id}/assess-preview", ['current_study_id' => $study->id])
        ->assertOk()->json('data'));
});

it('does not replace an unknown or foreign baseline with another study', function () {
    responseStudy($this->patient, '2026-01-01', [40]);
    $current = responseStudy($this->patient, '2026-03-01', [20]);
    $foreign = responseStudy(responsePatient('RESPONSE-2'), '2026-01-01', [40]);

    foreach ([$foreign->id, 0, 999999] as $baseline) {
        $this->actingAs($this->user, 'sanctum')
            ->postJson("/api/imaging/patients/{$this->patient->id}/compute-response", [
                'current_study_id' => $current->id, 'baseline_study_id' => $baseline,
            ])->assertNotFound();
    }

    expect(ImagingResponseAssessment::count())->toBe(0);
});

it('clears earlier numbers when a recalculation is not evaluable', function () {
    responseStudy($this->patient, '2026-01-01', [40]);
    $current = responseStudy($this->patient, '2026-03-01', [20]);
    $compute = fn () => $this->actingAs($this->user, 'sanctum')
        ->postJson("/api/imaging/patients/{$this->patient->id}/compute-response", ['current_study_id' => $current->id])
        ->assertOk()->json('data');

    expect($compute()['response_category'])->toBe('PR');
    $current->imagingMeasurements()->update(['target_lesion' => false]);
    expectNotEvaluable($compute());
    expect(ImagingResponseAssessment::count())->toBe(1);
});

it('stores a manual assessment as entered, whatever the criteria', function () {
    $baseline = responseStudy($this->patient, '2026-01-01', []);
    $current = responseStudy($this->patient, '2026-03-01', []);

    $this->actingAs($this->user, 'sanctum')
        ->postJson("/api/imaging/patients/{$this->patient->id}/response-assessments", [
            'criteria_type' => 'rano', 'assessment_date' => '2026-03-02', 'response_category' => 'PR',
            'baseline_study_id' => $baseline->id, 'current_study_id' => $current->id,
            'percent_change_from_baseline' => -55, 'rationale' => 'Read by a person',
        ])
        ->assertCreated()
        ->assertJsonPath('data.criteria_type', 'rano')
        ->assertJsonPath('data.response_category', 'PR')
        ->assertJsonPath('data.percent_change_from_baseline', -55)
        ->assertJsonPath('data.source_type', 'manual');
});

it('withholds legacy and outdated calculations without overwriting the stored history', function () {
    $baseline = responseStudy($this->patient, '2026-01-01', [30]);
    $current = responseStudy($this->patient, '2026-03-01', [15]);
    $url = "/api/imaging/patients/{$this->patient->id}";
    $payload = ['baseline_study_id' => $baseline->id, 'current_study_id' => $current->id, 'criteria_type' => 'recist'];
    $this->actingAs($this->user, 'sanctum');
    $this->postJson("$url/compute-response", $payload)->assertSuccessful()
        ->assertJsonPath('data.calculation_version', 'paired-targets-nadir-v3');
    $this->getJson("$url/response-assessments")->assertOk()
        ->assertJsonPath('data.0.requires_recalculation', false)->assertJsonPath('data.0.response_category', 'PR');
    $row = ImagingResponseAssessment::sole();
    $row->update(['calculation_version' => null]);
    $legacy = $this->getJson("$url/response-assessments")->assertOk()
        ->assertJsonPath('data.0.requires_recalculation', true)->json('data.0');
    expectNotEvaluable($legacy);
    expect($row->fresh()->response_category)->toBe('PR');
    $this->postJson("$url/compute-response", $payload)->assertSuccessful();
    $current->imagingMeasurements()->delete();
    $outdated = $this->getJson("$url/response-assessments")->assertOk()
        ->assertJsonPath('data.0.requires_recalculation', true)->json('data.0');
    expectNotEvaluable($outdated);
    expect($row->fresh()->response_category)->toBe('PR');
});

it('measures progression from the smallest earlier sum, not from baseline', function (array $sums, string $category, float $nadir, ?float $fromNadir) {
    $studies = collect($sums)->map(fn ($sum, $month) => responseStudy($this->patient, sprintf('2026-%02d-01', $month + 1), [$sum]));
    $results = responseResults($this, $studies->first(), $studies->last());
    $results['list'] = $this->getJson("/api/imaging/patients/{$this->patient->id}/response-assessments")->json('data.0');

    foreach (['preview', 'compute'] as $endpoint) {
        expect($results[$endpoint]['response_category'])->toBe($category)
            ->and((float) $results[$endpoint]['nadir_value'])->toBe($nadir)
            ->and($results[$endpoint]['percent_change_from_nadir'])->toEqual($fromNadir);
    }
    expect($results['list']['requires_recalculation'])->toBeFalse();
})->with([
    'regrowth still below baseline' => [[100.0, 50.0, 80.0], 'PD', 50.0, 60.0],
    'regrowth that is also 30% below baseline' => [[100.0, 40.0, 60.0], 'PD', 40.0, 50.0],
    'regrowth under 5 mm' => [[20.0, 10.0, 14.0], 'PR', 10.0, 40.0],
    'return after disappearing' => [[30.0, 0.0, 4.0], 'PD', 0.0, null],
    'still shrinking' => [[100.0, 60.0, 50.0], 'PR', 60.0, -16.67],
]);

it('names earlier studies whose lesions do not match and leaves them out of the nadir', function () {
    responseStudy($this->patient, '2026-01-01', [['target_lesion_number' => 1, 'value_numeric' => 100]]);
    responseStudy($this->patient, '2026-02-01', [['target_lesion_number' => 9, 'value_numeric' => 10]]);
    $current = responseStudy($this->patient, '2026-03-01', [['target_lesion_number' => 1, 'value_numeric' => 100]]);

    $result = $this->actingAs($this->user, 'sanctum')
        ->postJson("/api/imaging/patients/{$this->patient->id}/compute-response", ['current_study_id' => $current->id])->json('data');
    expect($result['response_category'])->toBe('SD')
        ->and((float) $result['nadir_value'])->toBe(100.0)
        ->and($result['rationale'])->toContain('do not match: 1');
});

it('starts from the first study that has target lesions', function () {
    $scout = responseStudy($this->patient, '2026-01-01', []);
    $baseline = responseStudy($this->patient, '2026-02-01', [50]);
    $url = "/api/imaging/patients/{$this->patient->id}";
    $this->actingAs($this->user, 'sanctum');

    $this->getJson("$url/response-assessments")->assertOk()->assertJsonCount(0, 'data');
    expectNotEvaluable($this->postJson("$url/compute-response", [
        'baseline_study_id' => $scout->id, 'current_study_id' => $baseline->id,
    ])->json('data'));

    $current = responseStudy($this->patient, '2026-03-01', [30]);
    $this->postJson("$url/compute-response", ['current_study_id' => $current->id])
        ->assertJsonPath('data.baseline_study_id', $baseline->id)->assertJsonPath('data.response_category', 'PR');
});

it('keeps a confirmation when the same result is computed again', function () {
    $baseline = responseStudy($this->patient, '2026-01-01', [30]);
    $current = responseStudy($this->patient, '2026-03-01', [15]);
    $url = "/api/imaging/patients/{$this->patient->id}/compute-response";
    $payload = ['baseline_study_id' => $baseline->id, 'current_study_id' => $current->id];
    $this->actingAs($this->user, 'sanctum')->postJson($url, $payload)->assertOk();
    ImagingResponseAssessment::sole()->update(['is_confirmed' => true]);

    $this->postJson($url, $payload)->assertOk()->assertJsonPath('data.is_confirmed', true);

    $current->imagingMeasurements()->update(['value_numeric' => 60]);
    $this->postJson($url, $payload)->assertOk()
        ->assertJsonPath('data.is_confirmed', false)->assertJsonPath('data.response_category', 'PD');
});
