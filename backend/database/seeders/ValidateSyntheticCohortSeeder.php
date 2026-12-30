<?php

namespace Database\Seeders;

use Database\Seeders\SyntheticCohort\Validation\Audit;
use Database\Seeders\SyntheticCohort\Validation\ClinicalRecords;
use Database\Seeders\SyntheticCohort\Validation\Diagnostics;
use Database\Seeders\SyntheticCohort\Validation\Studies;
use Database\Seeders\SyntheticCohort\Validation\Workspace;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/** Read-only acceptance check for a pristine install or a rehearsal of the 33-person upgrade. */
final class ValidateSyntheticCohortSeeder extends Seeder
{
    public function run(): void
    {
        $result = $this->validate();
        $this->command?->info('PASS Synthetic cohort at '.SyntheticCohortSeeder::ANCHOR);
        foreach ($result as $section => $metrics) {
            $fields = [];
            foreach ($metrics as $key => $value) {
                $fields[] = $key.'='.$value;
            }
            $this->command?->line($section.'  '.implode('  ', $fields));
        }
    }

    public function validate(): array
    {
        SyntheticCohortSeeder::requireSyntheticDatabase();

        return DB::transaction(function () {
            if (DB::transactionLevel() === 1) {
                DB::statement('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
            }
            $audit = new Audit;
            $patients = $audit->all('clinical.patients');
            $expected = array_keys(SyntheticCohortSeeder::data('reviews'));
            $audit->check($patients->count() === 43 && count($expected) === 43
                && ! array_diff($expected, $patients->pluck('mrn')->all()), 'Expected exactly the 43 synthetic patients');
            $deaths = $patients->whereNotNull('deceased_at');
            $audit->check($deaths->count() >= 5 && $deaths->count() <= 7
                && $deaths->every(fn ($p) => str_starts_with($p->mrn, 'GC-') || str_starts_with($p->mrn, 'DEMO-ON-')),
                'Expected 5 to 7 deaths in the advanced cancer histories');
            $audit->finish();

            $clinical = new ClinicalRecords($audit);
            $studies = new Studies($audit);
            $workspace = new Workspace($audit);
            $diagnostics = new Diagnostics($audit);
            foreach ($patients as $patient) {
                $clinical->verify($patient);
                $studies->verify($patient);
                $diagnostics->verify($patient);
                $workspace->verify($patient);
            }
            $tables = [
                'visits' => 'clinical.visits', 'notes' => 'clinical.clinical_notes', 'measurements' => 'clinical.measurements',
                'medications' => 'clinical.medications', 'studies' => 'clinical.imaging_studies',
            ];
            $totals = $minima = [];
            foreach ($tables as $name => $table) {
                $totals[$name] = $audit->all($table)->count();
                $minima[$name] = $audit->all($table)->countBy('patient_id')->min();
            }
            $totals['variants'] = $audit->all('clinical.genomic_variants')->count();
            $totals['segmentations'] = $audit->all('clinical.imaging_segmentations')->count();
            $audit->check($totals['segmentations'] === 131, 'Expected all 131 original synthetic segmentation records');
            $team = $workspace->summary();
            foreach (['cases', 'case_discussions', 'decisions', 'decision_votes', 'follow_ups', 'patient_flags', 'patient_tasks', 'commons_messages'] as $table) {
                $team[$table] = $audit->all('app.'.$table)->count();
            }
            $results = ['Roster' => ['patients' => $patients->count(), 'deaths' => $deaths->count()],
                'Total' => $totals, 'Minimum' => $minima, 'Workspace' => $team, 'Diagnostics' => $diagnostics->summary(),
                'RECIST' => $studies->summary()];
            $audit->finish();

            return $results;
        });
    }
}
