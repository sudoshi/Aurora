<?php

namespace Database\Seeders\SyntheticCohort;

use App\Models\CaseTemplate;
use App\Services\Packs\CardiacHeartTeamPack;
use Carbon\CarbonImmutable;
use Database\Seeders\CardiacDemoSeeder;
use Database\Seeders\SyntheticCohortSeeder as Cohort;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Reconcile the original demo inserts in place so saved links retain their IDs.
 * A repair needs both fixture provenance and a SHA-256 match on the old payload.
 * Never take over a participant's chart by matching a name, code or date alone.
 */
final class FixtureRepairs
{
    private array $pending = [];

    public function prepare(int $patient, string $mrn, array $chart): array
    {
        $links = [];
        $golden = str_starts_with($mrn, 'GC-');
        foreach ($chart['repairs'] ?? [] as $table => $items) {
            if (! in_array($table, [...Charts::TABLES, 'cases', 'patients', 'outcome_trajectories', 'imaging_segmentations'], true)) {
                throw new RuntimeException("Unexpected original table $table.");
            }
            $name = $table === 'cases' ? 'app.cases' : "clinical.$table";
            $scope = DB::table("$name as r")->selectRaw('row_to_json(r) as payload');
            if (in_array($table, ['imaging_measurements', 'imaging_series', 'imaging_segmentations'], true)) {
                $scope->whereIn('imaging_study_id', DB::table('clinical.imaging_studies')
                    ->select('id')->where('patient_id', $patient)
                    ->whereIn('source_type', $table === 'imaging_segmentations' ? ['golden_cohort'] : ['golden_cohort', 'synthetic']));
            } else {
                $scope->where($table === 'patients' ? 'id' : 'patient_id', $patient);
            }
            // The original clinical inserts used matching audit stamps. A later
            // save might only change a relationship that the portable hash omits.
            // SampleCaseSeeder backdates updates, and segmentations have no updated_at.
            if (! in_array($table, ['cases', 'imaging_segmentations'], true)) {
                $scope->whereColumn('updated_at', 'created_at');
            }
            $tagged = array_keys(array_filter($items, fn ($change) => isset($change['fill'])));
            $added = (clone $scope);
            if ($table === 'cases') {
                $scope->whereNull('deleted_at')->where('created_by', DB::table('app.users')
                    ->select('id')->where('email', 'admin@acumenus.net'));
                if ($mrn === CardiacDemoSeeder::MRN) {
                    $scope->where('template_id', DB::table('app.case_templates')->select('id')
                        ->where('slug', CardiacHeartTeamPack::SLUG));
                }
            } elseif (str_starts_with($mrn, 'CX-')) {
                $scope = null;
            } elseif ($golden && in_array($table, ['drug_eras', 'outcome_trajectories'], true)) {
                // These two original GoldenCohortSeeder inserts did not carry source tags.
                $seeded = CarbonImmutable::parse(DB::table('clinical.patients')->where('id', $patient)->value('created_at'));
                $scope->whereBetween('created_at', [$seeded, $seeded->addMinute()]);
                if ($table === 'outcome_trajectories') {
                    // The design preview aligned the original import clock with the
                    // clinical assessment. Accept only that exact date or the initial
                    // installation minute, in addition to the full payload match.
                    $expected = $items['base-0']['set'];
                    $scope->where(fn ($q) => $q->whereBetween('computed_at', [$seeded, $seeded->addMinute()])
                        ->when(isset($expected['decision_tags']), fn ($q) => $q->orWhere('computed_at', $expected['computed_at'])));
                }
            } elseif ($golden && $table === 'imaging_segmentations') {
                $scope->whereNull('source_type')->whereNull('source_id')->whereNull('created_at')
                    ->where('segmentation_uid', 'like', "1.2.840.$mrn.S%");
            } elseif ($golden && $table === 'imaging_measurements') {
                $scope->whereNull('source_type')->where('source_id', 'like', "1.2.840.$mrn.%");
            } elseif ($golden) {
                $scope->where('source_type', 'golden_cohort');
            } else {
                $scope->where('source_type', 'synthetic')->where('source_id', 'demo_seeder_v1');
            }

            $byHash = [];
            if ($tagged) {
                $added->where('source_type', 'synthetic')->whereIn('source_id',
                    array_map(fn ($key) => Cohort::SOURCE.":$mrn:$table:$key", $tagged));
            }
            foreach (array_filter([$scope, $tagged ? $added : null]) as $query) {
                foreach ($query->orderBy('id')->lockForUpdate()->get() as $record) {
                    $row = (array) json_decode($record->payload, false, 512, JSON_THROW_ON_ERROR);
                    $byHash[self::fingerprint($row, $table, $mrn)][] = $row['id'];
                }
            }
            foreach ($items as $key => $change) {
                $values = $change['set'] ?? $chart[$table][$key];
                $id = null;
                // The design preview had some of the corrections already. Its
                // payload must match exactly before completing the missing fields.
                $versions = [$change['sha256'] => $change['fill'] ?? null] + ($change['earlier'] ?? []);
                foreach ($versions as $hash => $fields) {
                    if (! empty($byHash[$hash])) {
                        $id = array_shift($byHash[$hash]);
                        if ($fields !== null) {
                            $values = array_intersect_key($values, array_flip($fields));
                        }
                        break;
                    }
                }
                $links[$table][$key] = $id;
                if ($id && $values) {
                    $this->pending[] = [$name, $id, $values];
                }
            }
        }

        if ($mrn === CardiacDemoSeeder::MRN && ! empty($links['cases']['base-0']) && ! empty($links['patients']['base-0'])) {
            $this->cardiacCalendar($patient, $links);
        }

        return $links;
    }

    /** Older standalone cardiac demos scheduled the checklist and board relative to installation. */
    private function cardiacCalendar(int $patient, array $links): void
    {
        $seeded = CarbonImmutable::parse(DB::table('clinical.patients')->where('id', $patient)->value('created_at'));
        $day = CarbonImmutable::parse(Cohort::ANCHOR);
        if ($seeded->isSameDay($day)) {
            return;
        }
        $owner = DB::table('app.users')->where('email', 'admin@acumenus.net')->value('id');
        $template = CaseTemplate::where('slug', CardiacHeartTeamPack::SLUG)->firstOrFail();
        $studyKeys = ['echo_reviewed' => 'base-0', 'ct_reviewed' => 'base-1'];
        foreach ($template->candidacy_rubric as $item) {
            $key = $studyKeys[$item['key']] ?? null;
            $study = $key ? ($links['imaging_studies'][$key] ?? null) : null;
            if ($key && ! $study) {
                continue;
            }
            DB::table('app.patient_tasks')->where([
                'patient_id' => $patient, 'created_by' => $owner, 'assigned_to' => $owner,
                'domain' => $study ? 'imaging' : 'general', 'record_ref' => $study ? "imaging:$study" : null,
                'title' => $item['label'], 'description' => 'Heart Team checklist: '.($item['required'] ? 'required' : 'optional').'.',
                'priority' => 'normal', 'status' => 'pending', 'completed_at' => null, 'completed_by' => null,
                'due_date' => $seeded->addDay()->toDateString(),
            ])->whereBetween('created_at', [$seeded->subSecond(), $seeded->addMinute()])
                ->whereColumn('updated_at', 'created_at')
                ->update(['created_at' => $day, 'updated_at' => $day, 'due_date' => $day->addDay()->toDateString()]);
        }
        $case = $links['cases']['base-0'];
        DB::table('app.clinical_sessions')->where([
            'created_by' => $owner, 'title' => 'Cardiac Heart Team (synthetic)',
            'description' => 'Agenda: '.implode('; ', $template->agenda).'.',
            'scheduled_at' => $seeded->addDays(2)->setTime(14, 0), 'duration_minutes' => 45,
            'status' => 'scheduled', 'session_type' => 'mdc', 'started_at' => null, 'ended_at' => null,
            'institution_id' => null, 'notes' => null, 'deleted_at' => null,
        ])->whereBetween('created_at', [$seeded, $seeded->addMinute()])->whereColumn('updated_at', 'created_at')
            ->whereIn('id', DB::table('app.session_cases')->select('session_id')->where([
                'case_id' => $case, 'presenter_id' => $owner, 'order' => 1, 'time_allotted_minutes' => 30, 'status' => 'pending',
            ]))->whereNotIn('id', DB::table('app.session_cases')->select('session_id')->where('case_id', '!=', $case))
            ->whereNotIn('id', DB::table('app.session_participants')->select('session_id'))
            ->update(['scheduled_at' => $day->addDays(2)->setTime(14, 0), 'created_at' => $day, 'updated_at' => $day]);
    }

    public function apply(array $links): void
    {
        foreach ($this->pending as [$table, $id, $values]) {
            $changes = self::resolve($values, $links);
            if ($changes !== null) {
                if (isset($changes['decision_tags'])) {
                    $changes['decision_tags'] = json_encode($changes['decision_tags'], JSON_THROW_ON_ERROR);
                }
                DB::table($table)->where('id', $id)->update($changes);
            }
        }
    }

    /** Skip a dependent insert if its original parent no longer matches. */
    public static function resolve(array $values, array $links): ?array
    {
        foreach (['visit' => ['visits', 'visit_id'], 'study' => ['imaging_studies', 'imaging_study_id'],
            'series' => ['imaging_series', 'imaging_series_id']] as $type => [$parent, $column]) {
            $key = $values[$type.'_key'] ?? null;
            if ($key === null) {
                continue;
            }
            if (! array_key_exists($key, $links[$parent] ?? [])) {
                throw new RuntimeException("Missing $parent reference $key.");
            }
            if ($links[$parent][$key] === null) {
                return null;
            }
            $values[$column] = $links[$parent][$key];
            unset($values[$type.'_key']);
        }

        return $values;
    }

    /**
     * Hash PostgreSQL row_to_json with sorted keys and no installation-specific IDs.
     * Normalize only values known to be generated by the original seeders.
     */
    private static function fingerprint(array $row, string $table, string $mrn): string
    {
        $created = CarbonImmutable::parse($row['created_at']);
        unset($row['id'], $row['patient_id'], $row['created_at'], $row['updated_at'],
            $row['computed_at'], $row['imaging_study_id'], $row['created_by']);
        foreach (['visit_id', 'imaging_series_id'] as $fk) {
            if (isset($row[$fk])) {
                $row[$fk] = true;
            }
        }
        if (($row['source_id'] ?? '') === 'demo_seeder_v1') {
            foreach (['study_uid', 'series_uid'] as $field) {
                if (isset($row[$field]) && preg_match('/^2\.25\.[a-zA-Z0-9]{32}$/D', $row[$field])) {
                    unset($row[$field]);
                }
            }
        }
        if ($table === 'cases' && isset($row['scheduled_at'])) {
            $scheduled = CarbonImmutable::parse($row['scheduled_at']);
            $days = (int) $created->startOfDay()->diffInDays($scheduled->startOfDay());
            $row['scheduled_at'] = $days.'@'.$scheduled->format('H:i');
        }
        if ($mrn === CardiacDemoSeeder::MRN) {
            $anchor = CarbonImmutable::parse(Cohort::ANCHOR);
            if ($table === 'cases') {
                unset($row['template_id']);
                $inputs = (array) $row['structured_data'];
                ksort($inputs);
                $row['structured_data'] = (object) $inputs;
            }
            if ($table === 'conditions' && in_array($row['onset_date'], [$created->subMonths(8)->toDateString(), $anchor->subMonths(8)->toDateString()], true)) {
                $row['onset_date'] = 'eight months before seed';
            }
            if ($table === 'imaging_studies') {
                $weeks = $row['modality'] === 'US' ? 5 : 2;
                if (in_array($row['study_date'], [$created->subWeeks($weeks)->toDateString(), $anchor->subWeeks($weeks)->toDateString()], true)) {
                    $row['study_date'] = 'relative to cardiac seed';
                }
            }
        }
        ksort($row);

        return hash('sha256', json_encode($row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
    }
}
