<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTruncation;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/*
 * Size of GET /api/patients/{id}/profile for synthetic histories.
 * docs/testing/patient-profile.md explains the results and how to print the report.
 */

uses(TestCase::class, DatabaseTruncation::class);

const PROFILE_TYPICAL = [
    'conditions' => 20, 'medications' => 25, 'procedures' => 15, 'measurements' => 300, 'observations' => 60,
    'visits' => 40, 'notes' => 60, 'imaging' => 6, 'genomics' => 80,
];

beforeEach(function () {
    $this->actingAs(User::factory()->create(), 'sanctum');
});

/**
 * Inserts rows in bulk. Every column that the profile returns is filled, as an import does.
 *
 * @param  Closure(int): array<string, mixed>  $row
 */
function profileRows(string $table, int $count, Closure $row): void
{
    foreach (array_chunk(range(1, $count), 1000) as $numbers) {
        DB::table("clinical.{$table}")->insert(array_map(
            fn (int $i): array => $row($i) + ['source_id' => "synthetic-{$i}", 'source_type' => 'synthetic', 'created_at' => '2026-01-01'],
            $numbers,
        ));
    }
}

/** @param array<string, int> $size */
function patientWithHistory(array $size): ClinicalPatient
{
    $patient = ClinicalPatient::factory()->create();
    $id = $patient->id;
    $day = fn (int $i): string => now()->subHours($i * 7)->toDateTimeString();
    $labs = [['Hemoglobin', '718-7', 'g/dL'], ['Creatinine', '2160-0', 'mg/dL'], ['Carcinoembryonic antigen', '2039-6', 'ng/mL'], ['Platelets', '777-3', '10*3/uL']];
    $updated = ['updated_at' => '2026-01-01'];

    profileRows('conditions', $size['conditions'], fn (int $i): array => ['patient_id' => $id, 'concept_name' => "Synthetic condition {$i}", 'concept_code' => (string) (254637000 + $i), 'vocabulary' => 'SNOMED', 'domain' => 'oncology', 'status' => 'active', 'onset_date' => $day($i)] + $updated);
    profileRows('medications', $size['medications'], fn (int $i): array => ['patient_id' => $id, 'drug_name' => "Synthetic drug {$i}", 'concept_code' => (string) (1000 + $i), 'vocabulary' => 'RxNorm', 'route' => 'oral', 'dose_value' => 80, 'dose_unit' => 'mg', 'frequency' => 'daily', 'start_date' => $day($i), 'status' => 'active'] + $updated);
    profileRows('procedures', $size['procedures'], fn (int $i): array => ['patient_id' => $id, 'procedure_name' => "Synthetic procedure {$i}", 'concept_code' => (string) (32000 + $i), 'vocabulary' => 'CPT', 'performed_date' => $day($i)] + $updated);
    profileRows('measurements', $size['measurements'], fn (int $i): array => ['patient_id' => $id, 'measurement_name' => $labs[$i % 4][0], 'concept_code' => $labs[$i % 4][1], 'vocabulary' => 'LOINC', 'value_numeric' => ($i * 37 % 1000) / 10, 'unit' => $labs[$i % 4][2], 'reference_range_low' => 1, 'reference_range_high' => 50, 'abnormal_flag' => $i % 5 ? null : 'H', 'measured_at' => $day($i)] + $updated);
    profileRows('observations', $size['observations'], fn (int $i): array => ['patient_id' => $id, 'observation_name' => 'ECOG performance status', 'concept_code' => '89247-1', 'vocabulary' => 'LOINC', 'value_text' => 'Synthetic value', 'value_numeric' => $i % 4, 'observed_at' => $day($i)] + $updated);
    profileRows('visits', $size['visits'], fn (int $i): array => ['patient_id' => $id, 'visit_type' => 'outpatient', 'facility' => 'Synthetic clinic', 'admission_date' => $day($i), 'discharge_date' => $day($i)] + $updated);
    profileRows('clinical_notes', $size['notes'], fn (int $i): array => ['patient_id' => $id, 'note_type' => 'progress', 'title' => "Synthetic note {$i}", 'content' => str_repeat("Synthetic sentence {$i} for a clinical note. ", 50), 'author' => 'Synthetic author', 'authored_at' => $day($i)] + $updated);
    profileRows('genomic_variants', $size['genomics'], fn (int $i): array => ['patient_id' => $id, 'gene' => 'GENE'.($i % 500), 'variant' => "c.{$i}A>G", 'variant_type' => 'SNV', 'chromosome' => (string) ($i % 22 + 1), 'position' => 1000000 + $i * 7919, 'ref_allele' => 'A', 'alt_allele' => 'G', 'zygosity' => 'heterozygous', 'allele_frequency' => ($i % 100) / 100, 'clinical_significance' => 'Uncertain significance', 'clinvar_disease' => 'Synthetic disease', 'clinvar_review_status' => 'criteria provided, single submitter', 'genome_build' => 'GRCh38'] + $updated);

    // Three series, four measurements and two segmentations per study.
    profileRows('imaging_studies', $size['imaging'], fn (int $i): array => ['patient_id' => $id, 'study_uid' => "2.25.{$id}.{$i}", 'modality' => 'CT', 'study_date' => $day($i), 'description' => 'CT chest with contrast', 'body_part' => 'CHEST', 'num_series' => 3, 'num_instances' => 300] + $updated);
    $studies = DB::table('clinical.imaging_studies')->where('patient_id', $id)->orderBy('id')->pluck('id')->all();
    $study = fn (int $i, int $each): int => $studies[intdiv($i - 1, $each)];
    profileRows('imaging_series', $size['imaging'] * 3, fn (int $i): array => ['imaging_study_id' => $study($i, 3), 'series_uid' => "2.25.{$id}.1.{$i}", 'series_number' => $i, 'modality' => 'CT', 'description' => 'Axial 1.25 mm', 'num_instances' => 100] + $updated);
    profileRows('imaging_measurements', $size['imaging'] * 4, fn (int $i): array => ['imaging_study_id' => $study($i, 4), 'measurement_type' => 'RECIST', 'target_lesion' => true, 'value_numeric' => $i % 60, 'unit' => 'mm', 'measured_at' => $day($i)] + $updated);
    profileRows('imaging_segmentations', $size['imaging'] * 2, fn (int $i): array => ['imaging_study_id' => $study($i, 2), 'segmentation_uid' => "2.25.{$id}.2.{$i}", 'algorithm' => 'synthetic', 'label' => 'primary_tumor', 'volume_mm3' => $i * 100]);

    return $patient;
}

/** Bytes of a section as the API encodes it. */
function sectionBytes(mixed $section): int
{
    return strlen((string) json_encode($section));
}

it('returns the complete history, with notes paged', function () {
    $patient = patientWithHistory(PROFILE_TYPICAL);

    $profile = $this->getJson("/api/patients/{$patient->id}/profile")->assertOk()->json('data');

    // A bound on any of these sections must come with a way to load the rest: the timeline,
    // lab trends, visit grouping and CSV export are all built from these rows.
    foreach (array_diff_key(PROFILE_TYPICAL, ['notes' => 0]) as $section => $count) {
        expect($profile[$section])->toHaveCount($count, "Profile section {$section} is incomplete");
    }
    expect($profile['notes']['data'])->toHaveCount(50)
        ->and($profile['notes']['total'])->toBe(PROFILE_TYPICAL['notes'])
        ->and($profile['notes']['last_page'])->toBe(2);
});

it('keeps each row small', function () {
    $patient = patientWithHistory(PROFILE_TYPICAL);

    $profile = $this->getJson("/api/patients/{$patient->id}/profile")->assertOk()->json('data');

    // About a third above the size measured on 2026-12-29. A long history multiplies every byte.
    $limits = [
        'conditions' => 300, 'medications' => 385, 'procedures' => 250, 'measurements' => 400,
        'observations' => 325, 'visits' => 265, 'imaging' => 4950, 'genomics' => 725,
    ];
    foreach ($limits as $section => $limit) {
        expect(intdiv(sectionBytes($profile[$section]), PROFILE_TYPICAL[$section]))
            ->toBeLessThanOrEqual($limit, "Rows in profile section {$section} grew");
    }
});

it('reports the size of long histories', function () {
    $sizes = [
        'typical' => PROFILE_TYPICAL,
        'long' => ['conditions' => 150, 'medications' => 200, 'procedures' => 150, 'measurements' => 10000, 'observations' => 1500, 'visits' => 800, 'notes' => 500, 'imaging' => 60, 'genomics' => 2000],
        'very long' => ['conditions' => 400, 'medications' => 500, 'procedures' => 400, 'measurements' => 50000, 'observations' => 5000, 'visits' => 2000, 'notes' => 2000, 'imaging' => 150, 'genomics' => 20000],
    ];

    $requests = [
        'complete' => '',
        'profile page' => '?records_only=1&sections=conditions,medications,procedures,measurements,observations,visits,imaging',
        'copilot' => '?records_only=1&sections=conditions,medications',
        'first pages' => '?records_only=1&sections=conditions,medications,procedures,measurements,observations,visits,imaging&event_limit=300',
    ];

    foreach ($sizes as $name => $size) {
        $url = '/api/patients/'.patientWithHistory($size)->id.'/profile';
        DB::statement('ANALYZE');
        $this->getJson($url)->assertOk();

        foreach ($requests as $request => $query) {
            gc_collect_cycles();
            memory_reset_peak_usage();
            $before = memory_get_usage();
            $start = hrtime(true);
            $body = $this->getJson($url.$query)->assertOk()->getContent();
            $ms = (hrtime(true) - $start) / 1e6;
            $peak = memory_get_peak_usage() - $before;

            $line = sprintf('%-10s %-13s %8.2f MB, %6.0f ms, %5.0f MB peak PHP memory', $name, $request, strlen($body) / 1e6, $ms, $peak / 1e6);
            foreach ($query === '' ? json_decode($body, true)['data'] : [] as $section => $rows) {
                $line .= sprintf("\n  %-20s %6d rows %10.1f kB", $section, $section === 'notes' ? count($rows['data']) : count($rows), sectionBytes($rows) / 1e3);
            }
            fwrite(STDERR, $line.PHP_EOL);
        }
    }
})->skip(! getenv('PROFILE_PAYLOAD_REPORT'), 'Set PROFILE_PAYLOAD_REPORT=1 to print the report');
