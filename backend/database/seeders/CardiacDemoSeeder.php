<?php

namespace Database\Seeders;

use App\Models\CaseAnnotation;
use App\Models\CaseTemplate;
use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\ImagingStudy;
use App\Models\ClinicalCase;
use App\Models\PatientTask;
use App\Models\Session;
use App\Models\SessionCase;
use App\Models\User;
use App\Services\CaseService;
use App\Services\CaseStateMachine;
use App\Services\Packs\CardiacHeartTeamPack;
use Carbon\CarbonImmutable;
use Database\Seeders\DemoPatients\DemoSeederHelper;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Installs the Cardiac Heart Team board and one synthetic case awaiting review.
 * An optional anchor keeps the full cohort's calendar fixed across installations.
 */
class CardiacDemoSeeder extends Seeder
{
    use DemoSeederHelper;

    /** Not DEMO-*: the main demo seeder deletes and recreates those patients. */
    public const MRN = 'SYN-TAVR-001';

    public function run(CardiacHeartTeamPack $pack, CaseService $cases, CaseStateMachine $machine, ?string $anchor = null): void
    {
        if (! config('beta.synthetic') || ! preg_match('/_(?:e2e|beta|test)$/', DB::connection()->getDatabaseName())) {
            throw new RuntimeException('The cardiac demo requires an isolated synthetic database.');
        }

        $day = CarbonImmutable::parse($anchor ?? 'now');
        DB::transaction(function () use ($pack, $cases, $machine, $day) {
            $template = CaseTemplate::where('slug', CardiacHeartTeamPack::SLUG)->first() ?? $pack->install();
            // Repeating the seeder must not undo anything a demo user has changed.
            if (ClinicalPatient::where('mrn', self::MRN)->exists()) {
                return;
            }
            $owner = User::where('email', 'admin@acumenus.net')->firstOrFail();
            $reviewer = User::where('email', 'reviewer@aurora.example')->first();
            [$patient, $echo, $ct] = $this->patient($day);

            $case = $cases->createCase([
                'title' => 'Heart Team review: aortic stenosis (synthetic)',
                'specialty' => $template->specialty,
                'case_type' => $template->case_type,
                'urgency' => 'routine',
                'status' => 'active',
                'patient_id' => $patient->id,
                'clinical_question' => $template->clinical_question_prompt,
                'summary' => $this->summary($template->data_schema),
                'template_id' => $template->id,
                'state' => $machine->initialState($template),
                'structured_data' => $this->inputs(),
            ], $owner->id);
            if ($reviewer !== null) {
                $cases->addTeamMember($case, $reviewer->id, 'reviewer');
            }

            $this->imagingNote($case, $owner, $echo->id, 'Echocardiogram for the Heart Team to review.');
            $this->imagingNote($case, $owner, $ct->id, 'Planning CT for the Heart Team to review.');
            $this->clearanceTasks($template->candidacy_rubric, $patient, $owner, ['echo_reviewed' => $echo->id, 'ct_reviewed' => $ct->id], $day);

            $pack->advance($case, 'workup');
            $pack->advance($case, 'heart_team_review');

            $session = Session::create([
                'title' => 'Cardiac Heart Team (synthetic)',
                'description' => 'Agenda: '.implode('; ', $template->agenda).'.',
                'scheduled_at' => $day->addDays(2)->setTime(14, 0),
                'duration_minutes' => 45,
                'session_type' => 'mdc',
                'status' => 'scheduled',
                'created_by' => $owner->id,
            ]);
            SessionCase::create([
                'session_id' => $session->id, 'case_id' => $case->id, 'order' => 1,
                'presenter_id' => $owner->id, 'time_allotted_minutes' => 30,
            ]);
        });
    }

    /** @return array{0: ClinicalPatient, 1: ImagingStudy, 2: ImagingStudy} */
    private function patient(CarbonImmutable $day): array
    {
        $patient = $this->createPatient([
            'mrn' => self::MRN, 'first_name' => 'Synthetic', 'last_name' => 'Valve-Demo',
            'date_of_birth' => '1944-05-01', 'sex' => 'Female',
        ]);
        $this->addCondition($patient, [
            'concept_name' => 'Nonrheumatic aortic (valve) stenosis', 'concept_code' => 'I35.0', 'vocabulary' => 'ICD10CM',
            'domain' => 'surgical', 'status' => 'active', 'onset_date' => $day->subMonths(8)->toDateString(),
        ]);
        $echo = $this->addImagingStudy($patient, [
            'study_date' => $day->subWeeks(5)->toDateString(), 'modality' => 'US', 'body_part' => 'Heart',
            'description' => 'Transthoracic echocardiogram (synthetic, no images)',
        ]);
        foreach ([['Aortic Valve Area', 0.8, 'cm²'], ['Mean Aortic Gradient', 44, 'mmHg'], ['LVEF', 55, '%']] as [$type, $value, $unit]) {
            $this->addImagingMeasurement($echo, ['measurement_type' => $type, 'value_numeric' => $value, 'unit' => $unit]);
        }
        $ct = $this->addImagingStudy($patient, [
            'study_date' => $day->subWeeks(2)->toDateString(), 'modality' => 'CT', 'body_part' => 'Heart',
            'description' => 'TAVR planning CT (synthetic, no images)',
        ]);

        return [$patient, $echo, $ct];
    }

    /** @return array<string, string> Text, exactly as the case form would send it. */
    private function inputs(): array
    {
        return [
            'referral_question' => 'Heart Team opinion requested for symptomatic aortic stenosis.',
            'nyha_class' => 'II',
            'aortic_valve_area_cm2' => '0.8',
            'mean_gradient_mmhg' => '44',
            'lvef_percent' => '55',
            'sts_prom_percent' => '3.1',
            'sts_prom_source' => 'Invented value for the demo; not calculated by Aurora.',
            'ischemic_heart_disease' => 'no',
            'heart_failure_history' => 'unknown',
            'cerebrovascular_disease' => 'no',
            'insulin_therapy' => 'no',
            'creatinine_mg_dl' => '1.1',
            'gait_speed_seconds' => '6.2',
            'patient_goals' => 'Wants to keep living independently.',
        ];
    }

    /**
     * The case page does not show the board's own fields yet, so the summary repeats them.
     *
     * @param  list<array{key: string, label: string}>  $fields
     */
    private function summary(array $fields): string
    {
        $inputs = $this->inputs();
        $entered = [];
        foreach ($fields as $field) {
            if (isset($inputs[$field['key']])) {
                $entered[] = preg_replace('/ \\([^)]* \\/ [^)]*\\)$/', '', $field['label']).': '.rtrim($inputs[$field['key']], '.');
            }
        }

        return 'Fictional patient for a research demo. All values are invented. '.implode('; ', $entered).'.';
    }

    private function imagingNote(ClinicalCase $case, User $author, int $studyId, string $text): void
    {
        CaseAnnotation::create([
            'case_id' => $case->id, 'user_id' => $author->id, 'domain' => 'imaging',
            'record_ref' => "imaging:{$studyId}", 'content' => $text,
        ]);
    }

    /**
     * One task per item on the board's checklist, linked to its imaging study if it has one.
     *
     * @param  list<array{key: string, label: string, required: bool}>  $rubric
     * @param  array<string, int>  $studies
     */
    private function clearanceTasks(array $rubric, ClinicalPatient $patient, User $owner, array $studies, CarbonImmutable $day): void
    {
        foreach ($rubric as $item) {
            $study = $studies[$item['key']] ?? null;
            $task = new PatientTask([
                'patient_id' => $patient->id, 'created_by' => $owner->id, 'assigned_to' => $owner->id,
                'domain' => $study ? 'imaging' : 'general',
                'record_ref' => $study ? "imaging:{$study}" : null,
                'title' => $item['label'],
                'description' => 'Heart Team checklist: '.($item['required'] ? 'required' : 'optional').'.',
                'due_date' => $day->addDay()->toDateString(),
                'priority' => 'normal', 'status' => 'pending',
            ]);
            $task->setCreatedAt($day)->setUpdatedAt($day)->save();
        }
    }
}
