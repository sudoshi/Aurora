<?php

use App\Models\Clinical\ClinicalNote;
use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\Condition;
use App\Models\Clinical\GenomicVariant;
use App\Models\Clinical\ImagingStudy;
use App\Models\Clinical\Measurement;
use App\Models\Clinical\Medication;
use App\Models\Clinical\Observation;
use App\Models\Clinical\PatientIdentifier;
use App\Models\Clinical\Procedure;
use App\Models\Clinical\Visit;
use App\Services\Adapters\FhirAdapter;
use App\Services\Genomics\FhirGenomicsReportExporter;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

/**
 * Exercises every FHIR R4 resource Aurora emits, through both the per-domain
 * and the full-profile paths. With FHIR_R4_OUTPUT_DIR set, the synthetic
 * resources are also written to disk for tests/fhir/validate.sh, which runs the
 * official HL7 validator over them.
 */
beforeEach(function () {
    config(['app.url' => 'https://aurora.test']);

    $this->patient = ClinicalPatient::create([
        'mrn' => 'SYNTHETIC-R4-01',
        'first_name' => 'Synthetic',
        'last_name' => 'Patient',
        'date_of_birth' => '1982-04-14',
        'sex' => 'Female',
    ]);
    $id = $this->patient->id;

    PatientIdentifier::create([
        'patient_id' => $id, 'identifier_type' => 'sample',
        'identifier_value' => 'SYNTHETIC-SAMPLE-01', 'source_system' => 'Outside Lab',
    ]);

    $visit = Visit::create([
        'patient_id' => $id, 'visit_type' => 'outpatient', 'facility' => 'Synthetic Clinic',
        'admission_date' => '2026-01-10 09:00:00', 'discharge_date' => '2026-01-10 10:30:00',
    ]);
    Visit::create(['patient_id' => $id, 'visit_type' => 'telehealth check', 'admission_date' => '2026-02-10 09:00:00']);

    foreach (['active', 'resolved', 'Stable'] as $i => $status) {
        Condition::create([
            'patient_id' => $id, 'concept_name' => "Synthetic condition {$i}", 'concept_code' => 'C34.90',
            'vocabulary' => 'ICD10CM', 'domain' => 'oncology', 'status' => $status,
            'onset_date' => '2025-11-01', 'resolution_date' => $status === 'active' ? null : '2025-12-01',
            'body_site' => 'Lung',
        ]);
    }
    foreach (['active', 'discontinued'] as $status) {
        Medication::create([
            'patient_id' => $id, 'drug_name' => 'Osimertinib', 'concept_code' => '1721560', 'vocabulary' => 'RxNorm',
            'route' => 'oral', 'dose_value' => 80, 'dose_unit' => 'mg', 'frequency' => 'daily',
            'start_date' => '2025-11-05', 'status' => $status,
        ]);
    }
    Procedure::create([
        'patient_id' => $id, 'procedure_name' => 'Lung biopsy', 'concept_code' => '0BBF3ZX',
        'vocabulary' => 'ICD10PCS', 'performed_date' => '2025-10-25',
    ]);
    Procedure::create([
        'patient_id' => $id, 'procedure_name' => 'Port placement', 'concept_code' => '36561',
        'vocabulary' => 'CPT', 'performed_date' => '2025-10-26',
    ]);
    foreach (['HCPCS' => 'J9271', 'ATC' => 'L01FA01', 'local' => 'TRIAL-ADC-001'] as $vocabulary => $code) {
        Medication::create([
            'patient_id' => $id, 'drug_name' => "Synthetic {$vocabulary} drug", 'concept_code' => $code,
            'vocabulary' => $vocabulary, 'start_date' => '2025-11-06', 'status' => 'active',
        ]);
    }
    Measurement::create([
        'patient_id' => $id, 'measurement_name' => 'CEA', 'concept_code' => '2039-6', 'vocabulary' => 'LOINC',
        'value_numeric' => 3.5, 'unit' => 'ng/mL', 'reference_range_low' => 0, 'reference_range_high' => 5,
        'abnormal_flag' => 'H', 'measured_at' => '2026-01-10 09:15:00',
    ]);
    Observation::create([
        'patient_id' => $id, 'observation_name' => 'Smoking status',
        'value_text' => 'Former smoker', 'observed_at' => '2026-01-10 09:20:00',
    ]);
    ClinicalNote::create([
        'patient_id' => $id, 'visit_id' => $visit->id, 'note_type' => 'progress', 'title' => 'Synthetic follow-up',
        'content' => 'Synthetic text.', 'authored_at' => '2026-01-10 09:30:00',
    ]);
    foreach (['CT', 'MRI', 'PET'] as $i => $modality) {
        ImagingStudy::create([
            'patient_id' => $id, 'study_uid' => "1.2.826.0.1.3680043.8.498.100{$i}", 'modality' => $modality,
            'study_date' => '2026-01-09', 'description' => "{$modality} synthetic",
        ]);
    }
    GenomicVariant::create([
        'patient_id' => $id, 'gene' => 'EGFR', 'variant' => 'L858R', 'variant_type' => 'SNV',
        'chromosome' => '7', 'position' => 55191822, 'ref_allele' => 'T', 'alt_allele' => 'G',
        'zygosity' => 'heterozygous', 'allele_frequency' => 0.42, 'clinical_significance' => 'pathogenic',
        'source_type' => 'upload', 'source_id' => '12',
    ]);
    GenomicVariant::create(['patient_id' => $id, 'gene' => 'TP53', 'source_type' => 'outside lab', 'source_id' => 'x 1']);
});

/** @return array<string, array<string, mixed>> emitted resources keyed by a stable file name */
function emittedFhirResources(ClinicalPatient $patient): array
{
    $adapter = new FhirAdapter;
    $id = (string) $patient->id;
    $profile = $adapter->getFullProfile($id);
    $domains = [
        'conditions' => [$adapter->getConditions($id), $profile['conditions']],
        'medications' => [$adapter->getMedications($id), $profile['medications']],
        'procedures' => [$adapter->getProcedures($id), $profile['procedures']],
        'measurements' => [$adapter->getMeasurements($id), $profile['measurements']],
        'observations' => [$adapter->getObservations($id), $profile['observations']],
        'visits' => [$adapter->getVisits($id), $profile['visits']],
        'notes' => [$adapter->getNotes($id)['data'], $profile['notes']['data']],
        'imaging' => [$adapter->getImaging($id), $profile['imaging']],
        'genomics' => [$adapter->getGenomics($id), $profile['genomics']],
    ];

    $resources = [
        'patient-direct' => $adapter->getPatient($id)['fhir'],
        'patient-profile' => $profile['patient']['fhir'],
        'genomics-bundle' => (new FhirGenomicsReportExporter)->exportForPatient($patient),
    ];
    foreach ($domains as $domain => [$direct, $full]) {
        foreach (['direct' => $direct, 'profile' => $full] as $path => $records) {
            foreach (array_values($records) as $i => $record) {
                $resources["{$domain}-{$path}-{$i}"] = $record['fhir'];
            }
        }
    }

    return $resources;
}

it('emits every supported resource and can hand them to the official validator', function () {
    $resources = emittedFhirResources($this->patient);

    expect(collect($resources)->pluck('resourceType')->unique()->sort()->values()->all())->toBe([
        'Bundle', 'Condition', 'DocumentReference', 'Encounter', 'ImagingStudy',
        'MedicationStatement', 'Observation', 'Patient', 'Procedure',
    ]);

    if ($dir = getenv('FHIR_R4_OUTPUT_DIR')) {
        foreach ($resources as $name => $resource) {
            file_put_contents("{$dir}/{$name}.json", json_encode($resource, JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR | JSON_PRESERVE_ZERO_FRACTION));
        }
    }
});

it('links every resource to its patient on both paths', function () {
    foreach (emittedFhirResources($this->patient) as $name => $resource) {
        if (! in_array($resource['resourceType'], ['Patient', 'Bundle'], true)) {
            expect($resource['subject']['reference'] ?? null)->toBe("Patient/{$this->patient->id}", $name);
        }
    }
});

it('never reuses a resource id across source tables', function () {
    $profile = (new FhirAdapter)->getFullProfile((string) $this->patient->id);
    $ids = collect(['measurements', 'observations', 'genomics'])
        ->flatMap(fn (string $domain) => collect($profile[$domain])->map(fn (array $r) => "Observation/{$r['fhir']['id']}"));

    expect($ids->duplicates()->all())->toBe([]);
    expect(collect($profile['measurements'])->pluck('fhir_id')->all())
        ->toBe(collect($profile['measurements'])->map(fn (array $r) => "Observation/{$r['fhir']['id']}")->all());
});

it('codes condition status without contradicting the abatement date', function () {
    $conditions = collect((new FhirAdapter)->getConditions((string) $this->patient->id))->keyBy('status');

    expect($conditions['active']['fhir']['clinicalStatus']['coding'][0]['code'])->toBe('active');
    expect($conditions['resolved']['fhir']['clinicalStatus']['coding'][0]['code'])->toBe('resolved');
    // An uncodable local status with an end date is no longer active, but is not asserted as resolved.
    expect($conditions['Stable']['fhir']['clinicalStatus']['coding'][0]['code'])->toBe('inactive');
    expect($conditions['active']['fhir']['onsetDateTime'])->toBe('2025-11-01');
});

it('reports discontinued medication as stopped and keeps code systems in the full profile', function () {
    $medications = collect((new FhirAdapter)->getFullProfile((string) $this->patient->id)['medications'])->keyBy('type_name');

    expect($medications['discontinued']['fhir']['status'])->toBe('stopped');
    expect($medications['active']['fhir']['medicationCodeableConcept']['coding'][0]['system'])
        ->toBe('http://www.nlm.nih.gov/research/umls/rxnorm');
});

it('uses the standard encounter and imaging codes', function () {
    $adapter = new FhirAdapter;
    $visits = collect($adapter->getVisits((string) $this->patient->id))->keyBy('visit_type');
    $studies = collect($adapter->getImaging((string) $this->patient->id))->keyBy('modality');

    expect($visits['outpatient']['fhir']['class']['code'])->toBe('AMB');
    expect($visits['telehealth check']['fhir']['class'])->toBe(['display' => 'telehealth check']);
    expect($studies['MRI']['fhir']['modality'][0]['code'])->toBe('MR');
    expect($studies['PET']['fhir']['modality'][0]['code'])->toBe('PT');
    expect($studies['CT']['fhir']['identifier'][0]['value'])->toStartWith('urn:oid:1.2.826');
});

it('carries the genome build and profile codes in the genomics report', function () {
    GenomicVariant::where('gene', 'EGFR')->update(['genome_build' => 'GRCh37']);
    $bundle = (new FhirGenomicsReportExporter)->exportForPatient($this->patient);
    $observation = $bundle['entry'][2]['resource'];
    $components = collect($observation['component'])
        ->flatMap(fn (array $c) => collect($c['code']['coding'])->mapWithKeys(fn (array $coding) => [$coding['code'] => $c]));

    expect(collect($observation['category'])->pluck('coding.0.code')->all())->toContain('laboratory', 'GE');
    expect($components['62374-4']['valueCodeableConcept']['coding'][0]['code'])->toBe('LA14029-5');
    expect($components['48018-6']['valueCodeableConcept']['text'])->toBe('EGFR');
    expect($components['69547-8']['valueString'])->toBe('T');
    expect($components['69551-0']['valueString'])->toBe('G');
    expect($components['81254-5']['valueRange']['low']['value'])->toBe(55191822);
    // An unknown build stays absent instead of being asserted.
    expect(json_encode($bundle['entry'][3]['resource']))->not->toContain('62374-4');
});

it('identifies the code system of every vocabulary Aurora stores', function () {
    $codings = collect(emittedFhirResources($this->patient))
        ->flatMap(fn (array $r) => [...($r['code']['coding'] ?? []), ...($r['medicationCodeableConcept']['coding'] ?? [])])
        ->filter(fn (array $coding) => isset($coding['code']))
        ->mapWithKeys(fn (array $coding) => [$coding['code'] => $coding['system'] ?? null]);

    expect($codings->only(['C34.90', '0BBF3ZX', '36561', 'J9271', 'L01FA01', '1721560', '2039-6', 'TRIAL-ADC-001'])->all())->toEqual([
        '0BBF3ZX' => 'http://www.cms.gov/Medicare/Coding/ICD10',
        '1721560' => 'http://www.nlm.nih.gov/research/umls/rxnorm',
        '2039-6' => 'http://loinc.org',
        '36561' => 'http://www.ama-assn.org/go/cpt',
        'C34.90' => 'http://hl7.org/fhir/sid/icd-10-cm',
        'J9271' => 'http://www.cms.gov/Medicare/Coding/HCPCSReleaseCodeSets',
        'L01FA01' => 'http://www.whocc.no/atc',
        // A local label identifies no published code system, so none is claimed.
        'TRIAL-ADC-001' => null,
    ]);
});

it('uses one Aurora component code system, defined in full, on every deployment', function () {
    $definition = json_decode(file_get_contents(base_path('tests/fhir/definitions/CodeSystem-aurora-genomics-components.json')), true);
    $defined = collect($definition['concept'])->pluck('display', 'code');

    $used = collect(app(FhirGenomicsReportExporter::class)->exportForPatient($this->patient)['entry'])
        ->flatMap(fn (array $entry) => $entry['resource']['component'] ?? [])
        ->flatMap(fn (array $component) => $component['code']['coding'])
        ->filter(fn (array $coding) => str_contains($coding['system'], 'aurora'));

    // The app URL in this test is not the canonical host: the identity must not follow it.
    expect($used->pluck('system')->unique()->values()->all())->toBe([$definition['url']]);
    expect($used->pluck('display', 'code')->diffAssoc($defined))->toBeEmpty();
    expect($definition['count'])->toBe($defined->count());
});
