<?php

namespace Database\Seeders\SyntheticCohort;

use App\Services\RareDisease\OdysseyStateMachine;
use Database\Seeders\SyntheticCohortSeeder as Cohort;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class DiagnosticHistory
{
    private array $hpo;

    public function __construct(private readonly OdysseyStateMachine $machine)
    {
        $this->hpo = Cohort::data('terminology')['HPO'];
    }

    public function record(int $patient, string $mrn, int $case, array $story, int $geneticist): void
    {
        $steps = $story['steps'];
        $status = array_key_last($steps);
        $start = $steps['referral'][0];
        $last = $steps[$status][0];
        $recorded = $story['recorded'] ?? $steps['mdt_review'][0];
        $identity = ['patient_id' => $patient, 'created_by' => $geneticist, 'created_at' => $start];
        $existing = DB::table('app.diagnostic_odysseys')->where($identity)->first();
        if ($existing) {
            // The three early pediatric / genetic examples had onset and evidence only.
            if (str_starts_with($mrn, 'CX-RD-') && ! $existing->deleted_at && $existing->title === $story['title']) {
                foreach ($story['features'] as $code => $feature) {
                    if (! $feature[0]) {
                        DB::table('app.phenotype_features')->where([
                            'odyssey_id' => $existing->id, 'recorded_by' => $geneticist, 'hpo_id' => $code,
                            'hpo_label' => $this->hpo[$code][1], 'excluded' => false, 'evidence' => $feature[1],
                            'onset_hpo_id' => $feature[2], 'severity_hpo_id' => null, 'frequency_hpo_id' => null,
                            'created_at' => $recorded, 'updated_at' => $recorded,
                        ])->update(['severity_hpo_id' => $feature[3]]);
                    }
                }
            }

            return;
        }

        $from = null;
        $progress = null;
        $solved = null;
        $previous = null;
        $history = [];
        foreach ($steps as $to => [$when, $note]) {
            if ($from === null ? $to !== 'referral' : (! $this->machine->canTransition($from, $to) || $when <= $previous)) {
                throw new RuntimeException("Invalid diagnostic history for $mrn.");
            }
            $history[] = [
                'from_status' => $from, 'to_status' => $to,
                'note' => $note, 'actor_id' => $geneticist, 'created_at' => $when, 'updated_at' => $when,
            ];
            $progress = $this->machine->progressStatusFor($to, $progress);
            if ($to === 'diagnosed') {
                $solved = $when;
            }
            $previous = $when;
            $from = $to;
        }
        $id = DB::table('app.diagnostic_odysseys')->insertGetId($identity + [
            'title' => $story['title'], 'referral_reason' => $story['reason'], 'case_id' => $case,
            'status' => $status, 'progress_status' => $progress,
            'solved_at' => $solved, 'updated_at' => max($last, $recorded),
        ]);
        foreach ($history as $row) {
            DB::table('app.odyssey_status_transitions')->insert(['odyssey_id' => $id] + $row);
        }
        foreach ($story['features'] as $code => $feature) {
            [$excluded, $evidence] = $feature;
            DB::table('app.phenotype_features')->insert([
                'odyssey_id' => $id, 'hpo_id' => $code, 'hpo_label' => $this->hpo[$code][1],
                'excluded' => $excluded, 'onset_hpo_id' => $feature[2] ?? null, 'severity_hpo_id' => $feature[3] ?? null,
                'evidence' => $evidence, 'recorded_by' => $geneticist,
                'created_at' => $recorded, 'updated_at' => $recorded,
            ]);
        }
    }
}
