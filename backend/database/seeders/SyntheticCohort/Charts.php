<?php

namespace Database\Seeders\SyntheticCohort;

use Database\Seeders\SyntheticCohortSeeder as Cohort;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class Charts
{
    public function patient(string $mrn, ?array $person): int
    {
        $patient = DB::table('clinical.patients')->where('mrn', $mrn)->first();
        if ($patient) {
            $expected = match (true) {
                str_starts_with($mrn, 'CX-') => $patient->source_type === 'synthetic' && $patient->source_id === Cohort::SOURCE.':'.$mrn,
                str_starts_with($mrn, 'GC-') => $patient->source_type === 'golden_cohort',
                default => $patient->source_type === 'synthetic' && $patient->source_id === 'demo_seeder_v1',
            };
            if (! $expected) {
                throw new RuntimeException("Fixture identity collision for $mrn.");
            }

            return $patient->id;
        }
        if (! $person || ! str_starts_with($mrn, 'CX-')) {
            throw new RuntimeException("Missing original synthetic chart $mrn.");
        }

        return DB::table('clinical.patients')->insertGetId($person + [
            'mrn' => $mrn, 'source_type' => 'synthetic', 'source_id' => Cohort::SOURCE.':'.$mrn,
            'created_at' => '2026-01-02 09:00:00', 'updated_at' => Cohort::ANCHOR,
        ]);
    }

    public const TABLES = [
        'patient_identifiers', 'conditions', 'condition_eras', 'medications', 'drug_eras',
        'observations', 'measurements', 'procedures', 'visits', 'clinical_notes',
        'imaging_studies', 'imaging_series', 'imaging_measurements', 'genomic_variants',
    ];

    public function import(int $patient, string $mrn, array $chart): ?int
    {
        $repairs = new FixtureRepairs;
        $links = $repairs->prepare($patient, $mrn, $chart);
        unset($chart['repairs']);
        $unknown = array_diff(array_keys($chart), self::TABLES);
        if ($unknown) {
            throw new RuntimeException('Unknown chart section: '.implode(', ', $unknown));
        }
        foreach (self::TABLES as $table) {
            $prefix = Cohort::SOURCE.":$mrn:$table:";
            $records = $chart[$table] ?? [];
            if ($records === []) {
                continue;
            }
            $studyChild = in_array($table, ['imaging_series', 'imaging_measurements'], true);
            $scope = DB::table("clinical.$table")->where('source_type', 'synthetic');
            if ($studyChild) {
                $scope->whereIn('imaging_study_id', DB::table('clinical.imaging_studies')->select('id')->where('patient_id', $patient));
            } else {
                $scope->where('patient_id', $patient);
            }
            $known = $scope->whereIn('source_id', array_map(fn ($key) => $prefix.$key, array_keys($records)))->pluck('id', 'source_id');
            foreach ($records as $key => $row) {
                $sourceId = $prefix.$key;
                $ref = $known[$sourceId] ?? null;
                if ($ref === null) {
                    if (! $studyChild) {
                        $row['patient_id'] = $patient;
                    }
                    $row = FixtureRepairs::resolve($row, $links);
                    if ($row === null) {
                        $links[$table][$key] = null;

                        continue;
                    }
                    $ref = DB::table("clinical.$table")->insertGetId($row + [
                        'source_type' => 'synthetic', 'source_id' => $sourceId,
                        'created_at' => Cohort::ANCHOR, 'updated_at' => Cohort::ANCHOR,
                    ]);
                }
                $links[$table][$key] = $ref;
            }
        }
        $repairs->apply($links);

        return $links['cases']['base-0'] ?? null;
    }
}
