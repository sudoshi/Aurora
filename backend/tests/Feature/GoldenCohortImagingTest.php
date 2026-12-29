<?php

use App\Models\Clinical\ImagingMeasurement;
use App\Models\Clinical\ImagingStudy;
use Database\Seeders\GoldenCohortSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

/** Every imaging study in the synthetic cohort files, by study_uid. */
function goldenStudies(): array
{
    $studies = [];

    foreach (glob(database_path('data/golden-cohort/*.json')) as $file) {
        foreach (json_decode(file_get_contents($file), true, flags: JSON_THROW_ON_ERROR) as $patient) {
            foreach ($patient['imaging_studies'] ?? [] as $study) {
                $studies[$study['study_uid']] = $study + ['mrn' => $patient['mrn']];
            }
        }
    }

    return $studies;
}

/** What a row says, in a form that can be compared with the files. */
function goldenRow(array|ImagingMeasurement $row): array
{
    return [
        'source_id' => $row['source_id'],
        'type' => $row['measurement_type'],
        'value' => (float) $row['value_numeric'],
        'unit' => $row['unit'],
        'target' => $row['target_lesion'],
        'number' => $row['target_lesion_number'] ?? null,
        'date' => substr((string) $row['measured_at'], 0, 10),
    ];
}

function expectSeededAsWritten(): void
{
    foreach (goldenStudies() as $uid => $study) {
        $seeded = ImagingStudy::where('study_uid', $uid)->sole()->imagingMeasurements()->orderBy('source_id')->get();

        expect($seeded->map(fn ($m) => goldenRow($m))->all())
            ->toBe(array_map(goldenRow(...), $study['measurements'] ?? []), $uid);
    }
}

it('gives every measurement its own identifier', function () {
    $ids = array_merge(...array_map(fn ($s) => array_column($s['measurements'] ?? [], 'source_id'), array_values(goldenStudies())));

    expect($ids)->toHaveCount(132)->and(array_unique($ids))->toHaveCount(132);
});

it('numbers a target only when the file names the structure', function () {
    $structures = [];
    $unnumbered = [];

    foreach (goldenStudies() as $uid => $study) {
        $labels = array_column($study['segmentations'] ?? [], 'label');
        $measurements = $study['measurements'] ?? [];
        $targets = array_values(array_filter($measurements, fn ($m) => $m['target_lesion']));
        // Rows and named structures are listed in the same order
        $listed = count($targets) === count($labels) ? $targets : $measurements;

        foreach ($listed as $i => $m) {
            if (! $m['target_lesion']) {
                expect($m)->not->toHaveKey('target_lesion_number');
            } elseif (count($listed) !== count($labels)) {
                expect($m)->not->toHaveKey('target_lesion_number');
                $unnumbered[] = $uid;
            } else {
                $structures[$study['mrn']][$m['target_lesion_number']][] = preg_replace('/_new$/', '', $labels[$i]);
            }
        }
    }

    foreach ($structures as $lesions) {
        $names = array_map(fn ($labels) => array_values(array_unique($labels)), array_values($lesions));
        expect(array_filter($names, fn ($n) => count($n) !== 1))->toBe([])
            ->and(array_unique(array_merge(...$names)))->toHaveCount(count($lesions));
    }

    expect($unnumbered)->toBe(['1.2.840.GC-BRCA-02.1', '1.2.840.GC-PDAC-02.2']);
});

it('keeps every measurement on a fresh seed and on repeat runs', function () {
    $this->seed(GoldenCohortSeeder::class);
    expectSeededAsWritten();
    $ids = ImagingMeasurement::orderBy('id')->pluck('id')->all();

    $this->seed(GoldenCohortSeeder::class);
    expectSeededAsWritten();
    expect(ImagingMeasurement::orderBy('id')->pluck('id')->all())->toBe($ids);
});

it('repairs a cohort that was seeded with collapsed rows', function () {
    $this->seed(GoldenCohortSeeder::class);

    // The earlier seeder left one row per study, type and date: the last one listed
    foreach (goldenStudies() as $study) {
        $rows = $study['measurements'] ?? [];
        ImagingMeasurement::whereIn('source_id', array_column(array_slice($rows, 0, -1), 'source_id'))->delete();
    }
    ImagingMeasurement::query()->update(['source_id' => null, 'target_lesion_number' => null]);
    $kept = ImagingMeasurement::orderBy('id')->pluck('id')->all();

    $this->seed(GoldenCohortSeeder::class);
    expectSeededAsWritten();
    expect(ImagingMeasurement::whereIn('id', $kept)->count())->toBe(count($kept));
});

it('leaves measurements entered in the app alone', function () {
    $this->seed(GoldenCohortSeeder::class);
    $seeded = ImagingMeasurement::where('source_id', '1.2.840.GC-NSCLC-01.1.M2')->sole();
    $entered = $seeded->replicate()->fill(['source_id' => null, 'source_type' => 'manual', 'target_lesion_number' => 7]);
    $entered->save();
    $seeded->delete();

    $this->seed(GoldenCohortSeeder::class);

    expect($entered->fresh()->only(['source_id', 'source_type', 'target_lesion_number']))
        ->toBe(['source_id' => null, 'source_type' => 'manual', 'target_lesion_number' => 7])
        ->and(ImagingMeasurement::where('source_id', '1.2.840.GC-NSCLC-01.1.M2')->count())->toBe(1);
});
