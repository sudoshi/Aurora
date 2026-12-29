<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\Condition;
use App\Models\Clinical\GenomicVariant;
use App\Models\Clinical\PatientFingerprint;
use App\Models\Clinical\PatientIdentifier;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;

const SNAPSHOT_ARGS = [
    '--representation' => 'clinical',
    '--source' => ['synthetic'],
    '--approved-by' => 'Test Operator',
];

beforeEach(function () {
    $this->directory = sys_get_temp_dir().'/aurora-federation-'.bin2hex(random_bytes(6));
    $this->path = $this->directory.'/cohort.json';
    config([
        'federation.export.enabled' => true,
        'federation.export.approved_sources' => ['synthetic'],
        'federation.export.path' => $this->path,
        'federation.export.min_patients' => 5,
    ]);
});

afterEach(fn () => File::deleteDirectory($this->directory));

function fingerprintedPatient(array $attributes = [], string $encoder = 'v1.0'): ClinicalPatient
{
    $patient = ClinicalPatient::factory()->create([
        'source_type' => 'synthetic',
        'date_of_birth' => now()->subYears(60)->subMonth(),
        ...$attributes,
    ]);
    PatientFingerprint::create([
        'patient_id' => $patient->id, 'clinical_available' => true, 'encoder_version' => $encoder,
    ]);
    DB::update(
        'UPDATE clinical.patient_fingerprints SET clinical_vector = ?::vector WHERE patient_id = ?',
        ['['.implode(',', array_fill(0, 256, 0.25)).']', $patient->id],
    );

    return $patient;
}

function snapshot(string $path): array
{
    return json_decode(File::get($path), true, flags: JSON_THROW_ON_ERROR);
}

it('is disabled and approves no source by default', function () {
    $defaults = (require config_path('federation.php'))['export'];

    expect($defaults['enabled'])->toBeFalse()
        ->and($defaults['approved_sources'])->toBe([]);
});

it('refuses to export without every approval', function (array $config, array $arguments, string $message) {
    collect(range(1, 5))->each(fn () => fingerprintedPatient());
    config($config);

    $this->artisan('federation:export-snapshot', [...SNAPSHOT_ARGS, ...$arguments])
        ->expectsOutputToContain($message)
        ->assertFailed();

    expect(File::exists($this->path))->toBeFalse();
})->with([
    'disabled' => [['federation.export.enabled' => false], [], 'disabled'],
    'source not approved' => [['federation.export.approved_sources' => []], [], 'APPROVED_SOURCES'],
    'one of two sources not approved' => [[], ['--source' => ['synthetic', 'tcia']], 'tcia'],
    'no source' => [[], ['--source' => []], '--source'],
    'no approver' => [[], ['--approved-by' => ' '], '--approved-by'],
    'unknown representation' => [[], ['--representation' => 'mrn'], '--representation'],
]);

it('exports only allow-listed fields, with no identifiers or free text', function () {
    $patients = collect(range(1, 5))->map(fn (int $i) => fingerprintedPatient([
        'mrn' => "SECRETMRN{$i}", 'first_name' => 'Secretfirst', 'last_name' => 'Secretlast',
    ]));
    $first = $patients->first();
    PatientIdentifier::create([
        'patient_id' => $first->id, 'identifier_type' => 'SSN', 'identifier_value' => '000-00-0000',
    ]);
    foreach ([
        ['ICD10CM', 'C43.9'], ['icd10cm', 'c43.9'], ['SNOMED', '372244006'],
        ['local', 'C43.9'], ['ICD10CM', 'Secretlast'], [null, null],
    ] as [$vocabulary, $code]) {
        Condition::create([
            'patient_id' => $first->id, 'concept_name' => 'Melanoma of Secretlast',
            'vocabulary' => $vocabulary, 'concept_code' => $code,
        ]);
    }
    GenomicVariant::factory()->create(['patient_id' => $first->id, 'gene' => 'BRAF', 'variant' => 'V600E Secretlast']);
    GenomicVariant::factory()->create(['patient_id' => $first->id, 'gene' => 'see Secretlast note']);

    $this->artisan('federation:export-snapshot', SNAPSHOT_ARGS)->assertSuccessful();

    $data = snapshot($this->path);
    expect(array_keys($data))->toBe(['embedding_model', 'patients'])
        ->and($data['embedding_model'])->toBe('fingerprint:clinical:v1.0')
        ->and($data['patients'])->toHaveCount(5);
    foreach ($data['patients'] as $row) {
        expect(array_keys($row))->toBe(['embedding', 'age', 'conditions', 'genomics'])
            ->and($row['embedding'])->toHaveCount(256)
            ->and($row['age'])->toBe(60);
    }
    $coded = collect($data['patients'])->firstWhere('genomics', ['BRAF']);
    expect($coded['conditions'])->toBe(['ICD10CM:C43.9', 'SNOMED:372244006'])
        ->and(stripos(File::get($this->path), 'secret'))->toBeFalse()
        ->and(File::get($this->path))->not->toContain('000-00-0000')
        ->and(fileperms($this->path) & 0777)->toBe(0600);
});

it('leaves out other sources, unlabelled sources and unavailable vectors', function () {
    collect(range(1, 5))->each(fn () => fingerprintedPatient());
    fingerprintedPatient(['source_type' => 'tcia']);
    fingerprintedPatient(['source_type' => null]);
    PatientFingerprint::where('patient_id', fingerprintedPatient()->id)->update(['clinical_available' => false]);

    $this->artisan('federation:export-snapshot', SNAPSHOT_ARGS)->assertSuccessful();

    expect(snapshot($this->path)['patients'])->toHaveCount(5);
});

it('top-codes age and uses age at death', function () {
    collect(range(1, 3))->each(fn () => fingerprintedPatient(['date_of_birth' => null]));
    fingerprintedPatient(['date_of_birth' => now()->subYears(101)]);
    fingerprintedPatient([
        'date_of_birth' => now()->subYears(80), 'deceased_at' => now()->subYears(30)->addMonth(),
    ]);

    $this->artisan('federation:export-snapshot', SNAPSHOT_ARGS)->assertSuccessful();

    expect(collect(snapshot($this->path)['patients'])->pluck('age')->filter()->sort()->values()->all())
        ->toBe([50, 90]);
});

it('stops when a code field holds a patient identifier, keeping the previous snapshot', function () {
    $patients = collect(range(1, 5))->map(fn () => fingerprintedPatient());
    $this->artisan('federation:export-snapshot', SNAPSHOT_ARGS)->assertSuccessful();
    $before = File::get($this->path);

    $patients->first()->update(['mrn' => '12345678']);
    Condition::create([
        'patient_id' => $patients->first()->id, 'concept_name' => 'x',
        'vocabulary' => 'SNOMED', 'concept_code' => '12345678',
    ]);

    $this->artisan('federation:export-snapshot', SNAPSHOT_ARGS)
        ->expectsOutputToContain('identifier')
        ->doesntExpectOutputToContain('12345678')
        ->assertFailed();

    expect(File::get($this->path))->toBe($before)
        ->and(File::files($this->directory, true))->toHaveCount(1);
});

it('refuses cohorts that are too small or mix encoder versions', function () {
    collect(range(1, 4))->each(fn () => fingerprintedPatient());
    $this->artisan('federation:export-snapshot', SNAPSHOT_ARGS)
        ->expectsOutputToContain('Fewer than 5')->assertFailed();

    fingerprintedPatient([], 'v2.0');
    $this->artisan('federation:export-snapshot', SNAPSHOT_ARGS)
        ->expectsOutputToContain('encoder versions')->assertFailed();

    expect(File::exists($this->path))->toBeFalse();
});

it('records who approved the export', function () {
    collect(range(1, 5))->each(fn () => fingerprintedPatient());
    Log::spy();

    $this->artisan('federation:export-snapshot', SNAPSHOT_ARGS)->assertSuccessful();

    Log::shouldHaveReceived('info')->withArgs(
        fn (string $message, array $context = []) => $message === 'federation.snapshot_exported'
            && $context['approved_by'] === 'Test Operator'
            && $context['sources'] === ['synthetic']
            && $context['patients'] === 5
            && $context['sha256'] === hash_file('sha256', $this->path)
    )->once();
});
