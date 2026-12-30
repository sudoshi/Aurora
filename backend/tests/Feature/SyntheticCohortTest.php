<?php

use App\Services\Imaging\ImagingResponseAssessmentService;
use Database\Seeders\AcmgGeneSpecificationSeeder;
use Database\Seeders\BetaTestSeeder;
use Database\Seeders\CardiacDemoSeeder;
use Database\Seeders\CommonsChannelSeeder;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\SuperuserSeeder;
use Database\Seeders\SyntheticCohort\Charts;
use Database\Seeders\SyntheticCohortSeeder;
use Database\Seeders\ValidateSyntheticCohortSeeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

beforeEach(function () {
    config([
        'beta.synthetic' => true,
        'beta.admin_password' => Str::random(36),
        'beta.reviewer_password' => Str::random(36),
    ]);
});

function syntheticPatientId(string $mrn): int
{
    return DB::table('clinical.patients')->where('mrn', $mrn)->sole()->id;
}

/** Includes row IDs, links, original audit stamps, account hashes and participant writes. */
function syntheticSnapshot(): array
{
    $sets = [
        'clinical' => [...Charts::TABLES, 'patients', 'outcome_trajectories', 'imaging_segmentations', 'variant_canonical_ids',
            'variant_classifications', 'classification_criteria', 'kb_change_alerts', 'acmg_gene_specifications'],
        'app' => ['users', 'cases', 'case_team_members', 'case_discussions', 'case_annotations', 'case_templates',
            'decisions', 'decision_votes', 'follow_ups', 'patient_tasks', 'patient_flags', 'clinical_sessions',
            'session_cases', 'session_participants', 'diagnostic_odysseys', 'phenotype_features',
            'odyssey_status_transitions', 'commons_messages', 'commons_channel_members'],
    ];
    $snapshot = [];
    foreach ($sets as $schema => $tables) {
        foreach ($tables as $table) {
            $rows = DB::table("$schema.$table")->orderBy('id')->get();
            $snapshot[$table] = hash('sha256', $rows->toJson(JSON_THROW_ON_ERROR));
        }
    }

    return $snapshot;
}

it('requires an isolated synthetic installation and fails before importing any records', function () {
    config(['beta.synthetic' => false]);
    expect(fn () => app(SyntheticCohortSeeder::class)->run())->toThrow(RuntimeException::class, 'dedicated synthetic')
        ->and(fn () => app(ValidateSyntheticCohortSeeder::class)->validate())->toThrow(RuntimeException::class, 'dedicated synthetic');
    config(['beta.synthetic' => true]);
    expect(fn () => app(SyntheticCohortSeeder::class)->run())->toThrow(RuntimeException::class, 'fictional roster')
        ->and(fn () => app(ValidateSyntheticCohortSeeder::class)->validate())->toThrow(RuntimeException::class, '43 synthetic patients')
        ->and(DB::table('clinical.patients')->count())->toBe(0)
        ->and(DB::table('app.users')->count())->toBe(0);
});

it('installs a complete synthetic workspace on another calendar date and repeats it without changes', function () {
    /** @var TestCase $this */
    $this->travelTo(now()->setDate(2027, 3, 12)->setTime(10, 0));
    $this->seed(DatabaseSeeder::class);
    expect(DB::table('clinical.patients')->count())->toBe(32);
    $this->seed(BetaTestSeeder::class);

    $before = syntheticSnapshot();
    $result = app(ValidateSyntheticCohortSeeder::class)->validate();
    expect($result['Roster'])->toBe(['patients' => 43, 'deaths' => 6])
        ->and($result['Workspace']['cases'])->toBe(43)
        ->and($result['Workspace']['clinicians'])->toBe(8)
        ->and($result['Diagnostics']['odysseys'])->toBe(10)
        ->and($result['Diagnostics']['alerts'])->toBe(6)
        ->and($result['Diagnostics']['worksheets'])->toBe(12)
        ->and($result['Minimum']['visits'])->toBeGreaterThanOrEqual(8)
        ->and($result['Minimum']['notes'])->toBeGreaterThanOrEqual(8)
        ->and($result['Minimum']['measurements'])->toBeGreaterThanOrEqual(40)
        ->and($result['RECIST']['PD'])->toBeGreaterThan(0)
        ->and($result['RECIST']['PR'])->toBeGreaterThan(0);

    $this->travel(5)->days();
    $this->seed([BetaTestSeeder::class, SyntheticCohortSeeder::class]);
    expect(syntheticSnapshot())->toBe($before);
});

it('upgrades an existing 33-person installation in place with original identifiers intact', function () {
    /** @var TestCase $this */
    $this->travelTo(now()->setDate(2027, 2, 16)->setTime(9, 0));
    $this->seed([SuperuserSeeder::class, CommonsChannelSeeder::class, BetaTestSeeder::class, DatabaseSeeder::class, CardiacDemoSeeder::class]);
    $patients = DB::table('clinical.patients')->pluck('id', 'mrn');
    $cases = DB::table('app.cases')->pluck('patient_id', 'id');
    expect($patients)->toHaveCount(33)->and($cases)->toHaveCount(13);
    $this->travel(4)->days();
    $this->seed(SyntheticCohortSeeder::class);
    $this->seed(ValidateSyntheticCohortSeeder::class);
    expect(DB::table('clinical.patients')->whereIn('mrn', $patients->keys())->pluck('id', 'mrn')->sortKeys()->all())->toBe($patients->sortKeys()->all())
        ->and(DB::table('app.cases')->whereIn('id', $cases->keys())->pluck('patient_id', 'id')->sortKeys()->all())->toBe($cases->sortKeys()->all());
    $pediatric = $patients['DEMO-RD-002'];
    expect(DB::table('app.clinical_sessions')->where('title', 'Cardiac Heart Team (synthetic)')->value('scheduled_at'))->toBe('2026-12-31 14:00:00')
        ->and(DB::table('app.patient_tasks')->where('patient_id', $patients['SYN-TAVR-001'])->where('due_date', '2026-12-30')->count())->toBe(6)
        ->and(DB::table('app.cases')->where('patient_id', $pediatric)->value('summary'))->toContain('She is 14')
        ->and(DB::table('clinical.visits')->where('patient_id', $pediatric)->min('admission_date'))->toStartWith('2012-01-08')
        ->and(DB::table('clinical.imaging_studies')->where(['patient_id' => $pediatric, 'body_part' => 'kidneys',
            'study_date' => '2026-01-10'])->sole()->modality)->toBe('US')
        ->and(DB::table('clinical.measurements')->where('patient_id', $patients['DEMO-RD-001'])
            ->where('concept_code', '1751-7')->where('value_numeric', 3.4)->value('abnormal_flag'))->toBe('L')
        ->and(DB::table('clinical.measurements')->where('concept_code', '78688-9')->value('abnormal_flag'))->toBe('N')
        ->and(DB::table('clinical.variant_classifications')->where('gene_symbol', 'CFH')->value('confirmed_at'))->toBeNull()
        ->and(DB::table('clinical.classification_criteria')->where('code', 'PS1')->count())->toBe(0);

    // A smaller sum than the prior scan can still be progressive relative to the nadir.
    $service = app(ImagingResponseAssessmentService::class);
    $course = collect($service->computeRecistAssessments($patients['DEMO-ON-002'])['data']);
    $assessment = $course->firstWhere('current_value', 43);
    expect($assessment['response_category'])->toBe('PD')
        ->and((float) $assessment['nadir_value'])->toBe(28.0)
        ->and((float) $assessment['baseline_value'])->toBe(53.0);
    $postoperative = collect($service->computeRecistAssessments($patients['GC-BRCA-04'])['data'])->last();
    expect($postoperative['response_category'])->toBe('NE')
        ->and(DB::table('clinical.imaging_measurements')->where('imaging_study_id', $postoperative['current_study_id'])
            ->where('target_lesion', true)->count())->toBe(0);
    $before = syntheticSnapshot();
    $this->seed(SyntheticCohortSeeder::class);
    expect(syntheticSnapshot())->toBe($before);
});

it('links a new note to an already corrected preview visit and reconciles the exact earlier renal study', function () {
    /** @var TestCase $this */
    $this->seed([SuperuserSeeder::class, CommonsChannelSeeder::class, BetaTestSeeder::class, DatabaseSeeder::class, CardiacDemoSeeder::class]);
    $patient = syntheticPatientId('DEMO-ON-002');
    $visit = DB::table('clinical.visits')->where('patient_id', $patient)->whereDate('admission_date', '2023-01-09')->sole()->id;
    DB::table('clinical.visits')->where('id', $visit)
        ->update(SyntheticCohortSeeder::data('charts/DEMO-ON-002')['repairs']['visits']['base-7']['set']);
    $before = (array) DB::table('clinical.visits')->find($visit);
    $study = DB::table('clinical.imaging_studies')->where('patient_id', syntheticPatientId('DEMO-RD-002'))
        ->where('study_date', '2026-01-10')->where('body_part', 'Kidneys')->sole()->id;
    DB::table('clinical.imaging_studies')->where('id', $study)->update([
        'study_uid' => '2.25.338311057854898039208758271719100880899', 'modality' => 'MR',
        'description' => 'Renal MRI after device-specific clearance', 'body_part' => 'kidneys', 'accession_number' => 'AVF33CA5B0',
    ]);
    DB::table('clinical.imaging_series')->where('imaging_study_id', $study)->update([
        'series_uid' => '2.25.92132338504934150096340279858148556471', 'modality' => 'MR',
        'description' => 'Coronal T2', 'num_instances' => 32,
    ]);
    $this->seed(SyntheticCohortSeeder::class);
    expect((array) DB::table('clinical.visits')->find($visit))->toBe($before)
        ->and(DB::table('clinical.clinical_notes')->where('visit_id', $visit)->where('note_type', 'consult_note')->count())->toBe(1)
        ->and(DB::table('clinical.imaging_studies')->find($study)->modality)->toBe('US')
        ->and(DB::table('clinical.imaging_series')->where('imaging_study_id', $study)->where('modality', 'US')->sum('num_instances'))->toEqual(51);
    $this->seed(ValidateSyntheticCohortSeeder::class);
});

it('preserves edited legacy payloads and participant records on the first upgrade and on rerun', function () {
    /** @var TestCase $this */
    $this->travelTo(now()->setDate(2027, 2, 16)->setTime(9, 0));
    $this->seed([SuperuserSeeder::class, CommonsChannelSeeder::class, BetaTestSeeder::class, DatabaseSeeder::class,
        CardiacDemoSeeder::class, AcmgGeneSpecificationSeeder::class]);
    $id = syntheticPatientId('DEMO-RD-001');
    $note = DB::table('clinical.clinical_notes')->where('patient_id', $id)->orderBy('id')->first();
    $linked = DB::table('clinical.clinical_notes')->where('patient_id', $id)->orderByDesc('id')->first();
    DB::table('clinical.clinical_notes')->where('id', $linked->id)
        ->update(['visit_id' => $note->visit_id, 'updated_at' => now()->addHour()]);
    $case = DB::table('app.cases')->where('patient_id', $id)->first();
    DB::table('clinical.clinical_notes')->where('id', $note->id)->update(['content' => 'Saved a private addition to this note.']);
    DB::table('app.cases')->where('id', $case->id)->update(['summary' => 'Saved a different question and summary.']);
    DB::table('clinical.acmg_gene_specifications')->where('gene_symbol', 'BRCA1')->update(['disease' => 'Existing curated entry']);
    $segmentation = DB::table('clinical.imaging_segmentations')->orderBy('id')->first()->id;
    DB::table('clinical.imaging_segmentations')->where('id', $segmentation)->update(['label' => 'Local contour revision']);
    $trajectory = DB::table('clinical.outcome_trajectories')->where('patient_id', syntheticPatientId('GC-BRCA-04'))->sole()->id;
    DB::table('clinical.outcome_trajectories')->where('id', $trajectory)->update(['decision_tags' => json_encode(['participant-review'])]);
    $task = DB::table('app.patient_tasks')->where('patient_id', syntheticPatientId('SYN-TAVR-001'))->orderBy('id')->first()->id;
    DB::table('app.patient_tasks')->where('id', $task)->update(['title' => 'Participant checklist edit']);
    $session = DB::table('app.clinical_sessions')->where('title', 'Cardiac Heart Team (synthetic)')->sole()->id;
    DB::table('app.clinical_sessions')->where('id', $session)->update(['notes' => 'Saved an additional question for the Heart Team.']);
    $manual = (array) $note;
    unset($manual['id']);
    $manual['source_type'] = 'manual';
    $manual['source_id'] = null;
    $copy = DB::table('clinical.clinical_notes')->insertGetId($manual);
    $originals = fn () => [
        (array) DB::table('clinical.clinical_notes')->find($copy),
        (array) DB::table('clinical.clinical_notes')->find($note->id),
        (array) DB::table('clinical.clinical_notes')->find($linked->id),
        (array) DB::table('app.cases')->find($case->id),
        (array) DB::table('clinical.imaging_segmentations')->find($segmentation),
        (array) DB::table('clinical.outcome_trajectories')->find($trajectory),
        (array) DB::table('app.patient_tasks')->find($task),
        (array) DB::table('app.clinical_sessions')->find($session),
        DB::table('clinical.acmg_gene_specifications')->where('gene_symbol', 'BRCA1')->value('disease'),
    ];
    $untouched = $originals();
    $this->seed(SyntheticCohortSeeder::class);
    expect($originals())->toBe($untouched)
        ->and(DB::table('app.case_discussions')->where('case_id', $case->id)->exists())->toBeFalse();

    $patient = syntheticPatientId('CX-RD-001');
    DB::table('clinical.clinical_notes')->where('patient_id', $patient)->where('note_type', 'genetic_report')
        ->update(['content' => 'Saved changes to the genetic report.']);
    DB::table('app.patient_tasks')->where('patient_id', $patient)->update(['title' => 'Edited during case conference']);
    DB::table('app.case_discussions')->where('patient_id', $patient)->whereNull('parent_id')->update(['deleted_at' => now()]);
    DB::table('clinical.kb_change_alerts')->where('patient_id', $patient)->update(['resolution_note' => 'A local decision']);
    DB::table('app.phenotype_features')->where('excluded', false)->update(['severity_hpo_id' => null, 'evidence' => 'Reviewed by the family']);
    $before = syntheticSnapshot();
    $this->seed(SyntheticCohortSeeder::class);
    expect(syntheticSnapshot())->toBe($before);
});

it('rejects contradictory data, broken links and incomplete histories in the persisted records', function () {
    /** @var TestCase $this */
    $this->seed([DatabaseSeeder::class, BetaTestSeeder::class]);
    $validate = fn () => app(ValidateSyntheticCohortSeeder::class)->validate();
    $validate();
    $begin = syntheticPatientId('CX-RD-001');
    $end = syntheticPatientId('GC-PDAC-05');
    $notes = DB::table('clinical.clinical_notes')->where('patient_id', $begin)->orderBy('id')->get();
    $move = syntheticPatientId('CX-SUR-002');
    $child = syntheticPatientId('DEMO-RD-002');
    $adult = syntheticPatientId('DEMO-PS-002');
    $bad = [
        ['clinical.visits', ['patient_id' => $begin], ['patient_id' => $move], '8 visits'],
        ['clinical.clinical_notes', ['patient_id' => $begin], ['patient_id' => $move], '8 detailed notes'],
        ['clinical.measurements', ['patient_id' => $begin], ['patient_id' => $move], '40 quantitative measurements'],
        ['clinical.visits', ['patient_id' => $begin], ['admission_date' => '2000-01-01'], 'outside life'],
        ['clinical.observations', ['patient_id' => $end], ['observed_at' => '2026-12-01'], 'outside life'],
        ['clinical.medications', ['patient_id' => $begin], ['end_date' => '2019-01-01'], 'ends before start'],
        ['clinical.medications', ['patient_id' => $begin], ['dose_value' => null], 'missing dose'],
        ['clinical.conditions', ['patient_id' => $begin, 'status' => 'resolved'], ['resolution_date' => null], 'resolution date'],
        ['clinical.conditions', ['patient_id' => $begin], ['concept_name' => 'Recurrent pregnancy loss'], 'sex-inconsistent condition'],
        ['clinical.measurements', ['patient_id' => $begin, 'concept_code' => '718-7'], ['value_numeric' => 500], 'physiologic bounds'],
        ['clinical.measurements', ['concept_code' => '78688-9'], ['abnormal_flag' => 'L'], 'abnormal flag'],
        ['clinical.measurements', ['patient_id' => $adult, 'concept_code' => '98979-8'], ['value_numeric' => 90], 'eGFR disagrees'],
        ['clinical.measurements', ['patient_id' => $child, 'concept_code' => '8302-2'], ['value_numeric' => 120], 'eGFR disagrees'],
        ['clinical.measurements', ['patient_id' => $adult, 'concept_code' => '731-0'], ['value_numeric' => 15], 'white cell differential'],
        ['clinical.clinical_notes', ['id' => $notes[0]->id], ['visit_id' => null], 'no matching visit'],
        ['clinical.clinical_notes', ['patient_id' => $child, 'source_id' => SyntheticCohortSeeder::SOURCE.':DEMO-RD-002:clinical_notes:follow-up-27'], ['visit_id' => null], 'no note, measurement or procedure'],
        ['clinical.clinical_notes', ['id' => $notes[1]->id], ['content' => $notes[0]->content], 'duplicate note body'],
        ['clinical.procedures', ['patient_id' => $begin], ['concept_code' => 'bad'], 'code or format'],
        ['clinical.imaging_studies', ['patient_id' => $begin], ['modality' => 'MRI'], 'modality'],
        ['clinical.imaging_studies', ['patient_id' => $begin], ['body_part' => 'unmapped_site'], 'body part'],
        ['clinical.imaging_measurements', ['measurement_name' => 'Accessible fluid depth'], ['measured_at' => '2026-11-24 23:59:00'], 'signed before measurements'],
        ['clinical.imaging_segmentations', ['label' => 'T9 marrow signal extent'], ['label' => 'T8 vertebral metastasis'], 'segmentation label'],
        ['clinical.outcome_trajectories', ['patient_id' => $end], ['computed_at' => '2027-03-12'], 'outside life'],
        ['clinical.genomic_variants', ['patient_id' => $begin], ['position' => 1], 'coordinates'],
        ['app.cases', ['patient_id' => $child], ['summary' => 'She is 8. Review seizure control after the last medication adjustment and confirm the renal surveillance plan.'], 'age inconsistent'],
        ['app.case_discussions', ['patient_id' => $begin], ['record_ref' => 'genomic:9999999'], 'chart reference'],
        ['app.phenotype_features', ['excluded' => false], ['severity_hpo_id' => null], 'HPO feature'],
        ['clinical.kb_change_alerts', ['patient_id' => $begin], ['source' => 'clinvar'], 'simulated reanalysis alert'],
        ['clinical.classification_criteria', ['code' => 'PM6'], ['points' => 100], 'classification criterion'],
    ];
    foreach ($bad as [$table, $where, $change, $message]) {
        DB::beginTransaction();
        try {
            expect(DB::table($table)->where($where)->update($change))->toBeGreaterThan(0);
            expect($validate)->toThrow(RuntimeException::class, $message);
        } finally {
            DB::rollBack();
        }
    }
    expect($validate()['Roster']['patients'])->toBe(43);
});
