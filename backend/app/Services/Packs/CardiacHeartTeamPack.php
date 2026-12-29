<?php

namespace App\Services\Packs;

use App\Models\CaseTemplate;
use App\Models\ClinicalCase;
use App\Services\CaseStateMachine;
use InvalidArgumentException;

/**
 * Cardiac Heart Team / TAVR board, defined as data for the board-template engine.
 *
 * It records what clinicians enter. It never calculates a score, applies a cut-off
 * or suggests a treatment, so keep such logic out of this class.
 */
final class CardiacHeartTeamPack
{
    public const SLUG = 'cardiac-heart-team-tavr';

    private const YES_NO = ['yes', 'no', 'unknown'];

    public function __construct(private readonly CaseStateMachine $machine) {}

    /** Adds or updates the board. A board that an administrator switched off stays off. */
    public function install(): CaseTemplate
    {
        return CaseTemplate::updateOrCreate(['slug' => self::SLUG], $this->definition());
    }

    /**
     * Moves the case along the board's pathway. Which path to take is the team's choice.
     */
    public function advance(ClinicalCase $case, string $to): ClinicalCase
    {
        $template = $case->template;
        if ($template?->slug !== self::SLUG) {
            throw new InvalidArgumentException('This case does not use the Cardiac Heart Team board.');
        }

        return $this->machine->advance($case, $to);
    }

    /**
     * Reads the entered values with their declared types. The case form and API store
     * text, so numbers are converted here. Unusable entries are listed, never guessed.
     *
     * @return array{values: array<string, float|string>, invalid: list<string>}
     */
    public function typedInputs(ClinicalCase $case): array
    {
        $values = [];
        $invalid = [];
        foreach ($this->fields() as $field) {
            $raw = $case->structured_data[$field['key']] ?? null;
            $text = is_scalar($raw) ? trim((string) $raw) : '';
            if ($text === '') {
                continue;
            }
            $usable = $field['type'] === 'number'
                ? is_numeric($text) && is_finite((float) $text)
                : ! isset($field['options']) || in_array($text, $field['options'], true);
            if ($usable) {
                $values[$field['key']] = $field['type'] === 'number' ? (float) $text : $text;
            } else {
                $invalid[] = $field['key'];
            }
        }

        return ['values' => $values, 'invalid' => $invalid];
    }

    /** @return array<string, mixed> */
    private function definition(): array
    {
        return [
            'name' => 'Cardiac Heart Team / TAVR (research demo)',
            // The values the case form and API accept, so a case can match its board.
            'specialty' => 'surgical',
            'case_type' => 'surgical_review',
            'description' => 'Heart Team review of aortic valve disease, from referral to follow-up. Synthetic research demo: risk inputs are entered by clinicians and are not scored.',
            'recommended_tabs' => ['overview', 'imaging', 'conditions', 'labs', 'timeline', 'decisions'],
            'decision_types' => ['treatment_recommendation', 'diagnostic_workup', 'referral', 'monitoring_plan'],
            'guideline_sets' => [],
            'default_team_roles' => ['interventional_cardiologist', 'cardiac_surgeon', 'cardiac_imaging', 'anesthesiologist', 'geriatrician', 'valve_coordinator'],
            'clinical_question_prompt' => 'What does the Heart Team need to decide for this patient, and what information is still missing?',
            'time_model' => 'episode_of_care',
            'data_schema' => $this->fields(),
            'candidacy_rubric' => [
                ['key' => 'echo_reviewed', 'label' => 'Echocardiogram reviewed', 'required' => true],
                ['key' => 'ct_reviewed', 'label' => 'Planning CT reviewed', 'required' => true],
                ['key' => 'surgical_review', 'label' => 'Cardiac surgery review recorded', 'required' => true],
                ['key' => 'anesthesia_review', 'label' => 'Anesthesia review recorded', 'required' => true],
                ['key' => 'frailty_recorded', 'label' => 'Frailty assessment recorded', 'required' => false],
                ['key' => 'patient_goals', 'label' => 'Patient goals and preferences recorded', 'required' => true],
            ],
            'agenda' => ['Referral question', 'Imaging review', 'Risk inputs', 'Patient goals', 'Options discussion', 'Decision and follow-up'],
            'state_machine' => $this->stateMachine(),
        ];
    }

    /** @return list<array{key: string, label: string, type: string, required: bool, options?: list<string>}> */
    private function fields(): array
    {
        $yesNo = fn (string $key, string $label): array => $this->field($key, "{$label} (yes / no / unknown)", options: self::YES_NO);

        return [
            $this->field('referral_question', 'Referral question', required: true),
            $this->field('nyha_class', 'NYHA class (I / II / III / IV)', options: ['I', 'II', 'III', 'IV']),
            $this->field('aortic_valve_area_cm2', 'Aortic valve area (cm²)', 'number'),
            $this->field('mean_gradient_mmhg', 'Mean aortic gradient (mmHg)', 'number'),
            $this->field('lvef_percent', 'LVEF (%)', 'number'),
            $this->field('access_assessment', 'Vascular access assessment'),
            $this->field('sts_prom_percent', 'STS-PROM as reported by the clinician (%)', 'number'),
            $this->field('sts_prom_source', 'STS-PROM source and date'),
            $yesNo('ischemic_heart_disease', 'Ischemic heart disease'),
            $yesNo('heart_failure_history', 'History of heart failure'),
            $yesNo('cerebrovascular_disease', 'Cerebrovascular disease'),
            $yesNo('insulin_therapy', 'Insulin therapy'),
            $this->field('creatinine_mg_dl', 'Creatinine (mg/dL)', 'number'),
            $this->field('gait_speed_seconds', '5-meter walk time (seconds)', 'number'),
            $this->field('clinical_frailty_scale', 'Clinical Frailty Scale, as assessed (1-9)', 'number'),
            $this->field('fev1_percent_predicted', 'FEV1 (% predicted)', 'number'),
            $yesNo('home_oxygen', 'Home oxygen'),
            $this->field('hemoglobin_g_dl', 'Hemoglobin (g/dL)', 'number'),
            $this->field('optimization_plan', 'Optimization plan'),
            $this->field('patient_goals', 'Patient goals and preferences'),
        ];
    }

    /**
     * @param  list<string>|null  $options
     * @return array{key: string, label: string, type: string, required: bool, options?: list<string>}
     */
    private function field(string $key, string $label, string $type = 'string', bool $required = false, ?array $options = null): array
    {
        return [
            'key' => $key, 'label' => $label, 'type' => $type, 'required' => $required,
            ...($options === null ? [] : ['options' => $options]),
        ];
    }

    /** @return array{initial: string, states: list<string>, transitions: list<array{from: string, to: string, event: string}>} */
    private function stateMachine(): array
    {
        $transitions = [
            ['referred', 'workup', 'begin_workup'],
            ['workup', 'heart_team_review', 'submit_for_review'],
            ['heart_team_review', 'workup', 'request_information'],
            ['heart_team_review', 'optimization', 'optimize'],
            ['optimization', 'heart_team_review', 'return_to_team'],
            ['heart_team_review', 'procedure_planning', 'plan_procedure'],
            ['heart_team_review', 'follow_up', 'choose_care_without_procedure'],
            ['procedure_planning', 'heart_team_review', 'return_to_team'],
            ['procedure_planning', 'procedure', 'begin_procedure'],
            ['procedure', 'recovery', 'begin_recovery'],
            ['recovery', 'follow_up', 'discharge'],
            ['follow_up', 'heart_team_review', 'return_to_team'],
            ['follow_up', 'closed', 'close'],
        ];

        return [
            'initial' => 'referred',
            'states' => ['referred', 'workup', 'heart_team_review', 'optimization', 'procedure_planning', 'procedure', 'recovery', 'follow_up', 'closed'],
            'transitions' => array_map(fn (array $t): array => ['from' => $t[0], 'to' => $t[1], 'event' => $t[2]], $transitions),
        ];
    }
}
