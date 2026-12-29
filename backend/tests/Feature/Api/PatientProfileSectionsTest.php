<?php

use App\Contracts\ClinicalDataAdapter;
use App\Models\Clinical\ClinicalNote;
use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\Condition;
use App\Models\Clinical\GenomicVariant;
use App\Models\Clinical\ImagingStudy;
use App\Models\Clinical\Measurement;
use App\Models\Clinical\Medication;
use App\Models\Clinical\Observation;
use App\Models\Clinical\Procedure;
use App\Models\Clinical\Visit;
use App\Models\User;
use App\Services\Adapters\ManualAdapter;
use Illuminate\Support\Facades\DB;

const PROFILE_KEYS = [
    'patient', 'conditions', 'medications', 'procedures', 'measurements', 'observations', 'visits', 'notes',
    'imaging', 'genomics', 'condition_eras', 'drug_eras', 'observation_periods',
];

beforeEach(function () {
    $this->actingAs(User::factory()->create(), 'sanctum');
    $this->patient = ClinicalPatient::factory()->create();
    $id = ['patient_id' => $this->patient->id];
    Condition::create($id + ['concept_name' => 'Synthetic condition', 'status' => 'active', 'onset_date' => '2026-01-01']);
    Medication::create($id + ['drug_name' => 'Synthetic drug', 'status' => 'active', 'start_date' => '2026-01-01']);
    Procedure::create($id + ['procedure_name' => 'Synthetic procedure', 'performed_date' => '2026-01-01']);
    Measurement::create($id + ['measurement_name' => 'CEA', 'value_numeric' => 3.5, 'measured_at' => '2026-01-01']);
    Observation::create($id + ['observation_name' => 'Synthetic observation', 'value_text' => 'x', 'observed_at' => '2026-01-01']);
    $visit = Visit::create($id + ['visit_type' => 'outpatient', 'admission_date' => '2026-01-01']);
    ClinicalNote::create($id + ['visit_id' => $visit->id, 'note_type' => 'progress', 'content' => 'Synthetic note', 'authored_at' => '2026-01-01']);
    ImagingStudy::create($id + ['study_uid' => '2.25.1', 'modality' => 'CT', 'study_date' => '2026-01-01']);
    GenomicVariant::factory()->create($id);
    $this->url = "/api/patients/{$this->patient->id}/profile";
    $this->profile = fn (string $query = ''): array => $this->getJson($this->url.$query)->assertOk()->json('data');
});

dataset('adapters', ['manual', 'fhir', 'omop']);

it('returns the complete profile without parameters', function (string $adapter) {
    config(['clinical.adapter' => $adapter]);

    $profile = ($this->profile)();

    expect(array_keys($profile))->toBe(PROFILE_KEYS)
        ->and(['patient', ...ClinicalDataAdapter::PROFILE_SECTIONS])->toBe(PROFILE_KEYS);
    foreach (['conditions', 'medications', 'procedures', 'measurements', 'observations', 'visits', 'imaging', 'genomics'] as $section) {
        expect($profile[$section])->toHaveCount(1, $section)
            ->and(array_key_exists($adapter, $profile[$section][0]))->toBe($adapter !== 'manual', $section);
    }
    expect($profile['notes']['total'])->toBe(1)
        ->and(array_key_exists($adapter, $profile['notes']['data'][0]))->toBe($adapter !== 'manual');
})->with('adapters');

it('returns each requested section exactly as the complete profile does', function (string $adapter) {
    config(['clinical.adapter' => $adapter]);
    $complete = ($this->profile)();

    foreach (ClinicalDataAdapter::PROFILE_SECTIONS as $section) {
        expect(($this->profile)("?sections={$section}"))
            ->toBe(['patient' => $complete['patient'], $section => $complete[$section]]);
    }
    expect(($this->profile)('?sections=visits,conditions,visits'))
        ->toBe(['patient' => $complete['patient'], 'conditions' => $complete['conditions'], 'visits' => $complete['visits']]);
})->with('adapters');

it('does not query sections that were not requested', function (string $adapter) {
    config(['clinical.adapter' => $adapter]);
    DB::enableQueryLog();

    ($this->profile)('?sections=visits,drug_eras');

    $sql = implode("\n", array_column(DB::getQueryLog(), 'query'));
    expect($sql)->toContain('visits');
    // Conditions are not listed: the patient's category is derived from them.
    foreach (['medications', 'procedures', 'measurements', 'observations', 'clinical_notes', 'imaging_studies', 'genomic_variants'] as $table) {
        expect($sql)->not->toContain("\"{$table}\"");
    }
})->with('adapters');

it('rejects section lists it cannot honor', function (string $query) {
    $this->getJson($this->url.$query)->assertUnprocessable()->assertJsonValidationErrors('sections');
})->with([
    'empty' => '?sections=',
    'blank' => '?sections=%20',
    'unknown' => '?sections=conditions,allergies',
    'trailing comma' => '?sections=conditions,',
    'patient is always included' => '?sections=patient',
    'array' => '?sections[]=conditions',
]);

it('leaves out the standards projection when only records are requested', function (string $adapter) {
    $manual = json_decode(json_encode((new ManualAdapter)->getFullProfile((string) $this->patient->id)), true);
    config(['clinical.adapter' => $adapter]);

    expect(($this->profile)()['conditions'][0])->toHaveKey($adapter)
        ->and(($this->profile)('?records_only=0')['conditions'][0])->toHaveKey($adapter)
        ->and(($this->profile)('?records_only=1'))->toBe($manual)
        ->and(($this->profile)('?records_only=1&sections=measurements'))
        ->toBe(['patient' => $manual['patient'], 'measurements' => $manual['measurements']]);
})->with(['fhir', 'omop']);

it('rejects an unclear records_only value', function () {
    $this->getJson($this->url.'?records_only=maybe')->assertUnprocessable()->assertJsonValidationErrors('records_only');
});

it('still answers 404 for an unknown patient', function () {
    $this->getJson('/api/patients/999999/profile?sections=conditions')->assertNotFound();
});
