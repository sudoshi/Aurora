<?php

namespace Database\Seeders;

use Database\Seeders\SyntheticCohort\Charts;
use Database\Seeders\SyntheticCohort\DiagnosticHistory;
use Database\Seeders\SyntheticCohort\VariantReviews;
use Database\Seeders\SyntheticCohort\Workspace;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Called after first reviewer creation, or explicitly as an additive upgrade.
 * Never rerun DatabaseSeeder over participant work to install this cohort.
 */
class SyntheticCohortSeeder extends Seeder
{
    public const ANCHOR = '2026-12-29';

    public const SOURCE = 'aurora_cohort_20261229';

    public static function data(string $file): array
    {
        return json_decode(file_get_contents(database_path("data/synthetic-cohort/$file.json")), true, 512, JSON_THROW_ON_ERROR);
    }

    public static function requireSyntheticDatabase(): void
    {
        $connection = DB::connection();
        if (! config('beta.synthetic') || $connection->getDriverName() !== 'pgsql'
            || ! preg_match('/_(?:e2e|beta|test)$/D', $connection->getDatabaseName())) {
            throw new RuntimeException('The longitudinal examples require a dedicated synthetic beta or test database.');
        }

    }

    public function run(): void
    {
        self::requireSyntheticDatabase();

        DB::transaction(function () {
            DB::selectOne('select pg_advisory_xact_lock(426129, 20261229)');
            $base = DB::table('clinical.patients')
                ->where(function ($q) {
                    $q->where('source_type', 'synthetic')->where('source_id', 'demo_seeder_v1')->where('mrn', 'like', 'DEMO-%');
                })->orWhere(function ($q) {
                    $q->where('source_type', 'golden_cohort')->where('mrn', 'like', 'GC-%');
                })->count();
            if ($base !== 32 || DB::table('clinical.patients')->whereNotIn('source_type', ['synthetic', 'golden_cohort'])->exists()
                || DB::table('clinical.patients')->whereNull('source_type')->exists()) {
                throw new RuntimeException('Expected the initialized fictional roster. No changes were made.');
            }
            if (! DB::table('clinical.patients')->where('mrn', CardiacDemoSeeder::MRN)->exists()) {
                $this->callWith(CardiacDemoSeeder::class, ['anchor' => self::ANCHOR]);
            }
            $this->call(AcmgGeneSpecificationSeeder::class);
            $workspace = new Workspace;
            $workspace->staff(self::data('clinicians'));
            $charts = new Charts;
            $journeys = self::data('journeys');
            $history = app(DiagnosticHistory::class);
            $variants = app(VariantReviews::class);
            $worksheets = self::data('variant-reviews');
            foreach (self::data('reviews') as $mrn => $review) {
                $patient = $charts->patient($mrn, $review['person'] ?? null);
                $original = $charts->import($patient, $mrn, self::data("charts/$mrn"));
                $case = $workspace->review($patient, $mrn, $review, $original);
                if (isset($worksheets[$mrn])) {
                    $variants->record($patient, $mrn, $worksheets[$mrn], $workspace->geneticist());
                }
                if (isset($journeys[$mrn])) {
                    $history->record($patient, $mrn, $case, $journeys[$mrn], $workspace->geneticist());
                }
            }
        });
        $this->command?->info('Synthetic clinical records and review teams are ready.');
    }
}
