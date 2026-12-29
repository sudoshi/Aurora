<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\ClinVarVariant;
use App\Models\Clinical\GenomicUpload;
use App\Models\Clinical\GenomicUploadVariant;
use App\Models\Clinical\GenomicVariant;
use App\Models\User;
use App\Services\Genomics\FhirGenomicsReportExporter;
use Database\Seeders\SuperuserSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;

uses(RefreshDatabase::class);

beforeEach(function () {
    app(SuperuserSeeder::class)->run();
    $this->actingAs(User::where('email', 'admin@acumenus.net')->first(), 'sanctum');
    $this->patient = ClinicalPatient::factory()->create(['mrn' => 'SYNTHETIC-FHIR-01']);
    fakeIsolatedLocalDisk('fhir-genomics-import');
});

function loincPart(string $code, array $value): array
{
    return ['code' => ['coding' => [['system' => 'http://loinc.org', 'code' => $code]]]] + $value;
}

function loincValue(string $code): array
{
    return ['valueCodeableConcept' => ['coding' => [['system' => 'http://loinc.org', 'code' => $code]]]];
}

/** A variant as the genomics-reporting guide's own examples encode it. Null removes a part. */
function fhirVariant(array $parts = [], array $overrides = []): array
{
    $components = array_filter(array_replace([
        'gene' => loincPart('48018-6', ['valueCodeableConcept' => ['coding' => [['system' => 'http://www.genenames.org', 'code' => 'HGNC:1097', 'display' => 'BRAF']]]]),
        'refseq' => loincPart('48013-7', ['valueCodeableConcept' => ['coding' => [['system' => 'http://www.ncbi.nlm.nih.gov/refseq', 'code' => 'NC_000007.13']]]]),
        'range' => loincPart('81254-5', ['valueRange' => ['low' => ['value' => 140453136]]]),
        'system' => loincPart('92822-6', loincValue('LA30102-0')),
        'ref' => loincPart('69547-8', ['valueString' => 'A']),
        'alt' => loincPart('69551-0', ['valueString' => 'T']),
        'state' => loincPart('53034-5', loincValue('LA6706-1')),
        'af' => loincPart('81258-6', ['valueQuantity' => ['value' => 0.5, 'code' => '%', 'system' => 'http://unitsofmeasure.org']]),
        'protein' => loincPart('48005-3', ['valueCodeableConcept' => ['coding' => [['system' => 'http://varnomen.hgvs.org', 'code' => 'NP_004324.2:p.(Val600Glu)']]]]),
    ], $parts));

    return array_filter(array_replace([
        'resourceType' => 'Observation', 'id' => 'v1', 'status' => 'final',
        'code' => ['coding' => [['system' => 'http://loinc.org', 'code' => '69548-6']]],
        'subject' => ['reference' => 'Patient/p1'], 'specimen' => ['reference' => 'Specimen/s1'],
        'component' => array_values($components),
    ] + loincValue('LA9633-4'), $overrides));
}

function fhirBundle(array ...$resources): array
{
    return ['resourceType' => 'Bundle', 'type' => 'collection', 'entry' => array_map(fn (array $r) => [
        'fullUrl' => "https://lab.example/fhir/{$r['resourceType']}/{$r['id']}", 'resource' => $r,
    ], [
        ['resourceType' => 'Specimen', 'id' => 's1', 'identifier' => [['value' => 'SYNTHETIC-FHIR-01']]],
        ...$resources,
    ])];
}

function uploadFhir(mixed $content, array $fields = [], string $name = 'report.json'): GenomicUpload
{
    $id = test()->postJson('/api/genomics/uploads', $fields + [
        'file' => UploadedFile::fake()->createWithContent($name, is_string($content) ? $content : json_encode($content)),
        'file_format' => 'fhir_genomics',
    ])->assertCreated()->json('data.id');

    return GenomicUpload::findOrFail($id);
}

function stagedFor(GenomicUpload $upload): Collection
{
    return GenomicUploadVariant::where('genomic_upload_id', $upload->id)->orderBy('id')->get();
}

it('imports a standard variant report and identifies its build from the reference sequence', function () {
    $upload = uploadFhir(fhirBundle(fhirVariant()));

    expect($upload->status)->toBe('mapped')->and($upload->genome_build)->toBe('GRCh37');
    $this->postJson("/api/genomics/uploads/{$upload->id}/import")->assertOk()->assertJsonPath('data.result.created', 1);

    $variant = GenomicVariant::where('patient_id', $this->patient->id)->sole();
    expect($variant->only(['gene', 'variant', 'chromosome', 'position', 'ref_allele', 'alt_allele', 'zygosity', 'genome_build', 'allele_frequency']))->toBe([
        'gene' => 'BRAF', 'variant' => 'NP_004324.2:p.(Val600Glu)', 'chromosome' => '7', 'position' => 140453136,
        'ref_allele' => 'A', 'alt_allele' => 'T', 'zygosity' => 'heterozygous', 'genome_build' => 'GRCh37',
        'allele_frequency' => '0.005000',
    ]);
});

it('imports a compressed report', function () {
    expect(uploadFhir(gzencode(json_encode(fhirBundle(fhirVariant()))), [], 'report.json.gz')->status)->toBe('mapped');
});

it('converts zero-based coordinates and reads the chromosome identifier', function () {
    $upload = uploadFhir(fhirBundle(fhirVariant([
        'refseq' => null, 'system' => loincPart('92822-6', loincValue('LA30100-4')),
        'chromosome' => loincPart('48000-4', loincValue('LA21276-3')),
    ])));

    expect(stagedFor($upload)->sole()->only(['chromosome', 'position', 'genome_build']))
        ->toBe(['chromosome' => 'X', 'position' => 140453137, 'genome_build' => null]);
});

it('round-trips an Aurora report without changing the variant', function (?string $build) {
    $source = GenomicVariant::create([
        'patient_id' => $this->patient->id, 'gene' => 'EGFR', 'variant' => 'L858R', 'chromosome' => '7',
        'position' => 55191822, 'ref_allele' => 'T', 'alt_allele' => 'G', 'zygosity' => 'homozygous',
        'allele_frequency' => 0.42, 'clinical_significance' => 'pathogenic', 'genome_build' => $build,
    ]);
    $upload = uploadFhir((new FhirGenomicsReportExporter)->exportForPatient($this->patient));
    $this->postJson("/api/genomics/uploads/{$upload->id}/import")->assertOk();

    $fields = ['patient_id', 'gene', 'variant', 'chromosome', 'position', 'ref_allele', 'alt_allele', 'zygosity', 'allele_frequency', 'clinical_significance', 'genome_build'];
    $copy = GenomicVariant::where('source_type', 'upload')->where('source_id', (string) $upload->id)->sole();
    expect($copy->only($fields))->toBe($source->refresh()->only($fields));
})->with(['GRCh37', 'GRCh38', null]);

it('takes clinical significance from a linked diagnostic implication, and none when they disagree', function () {
    $implication = fn (string $id, string $code, string $text) => [
        'resourceType' => 'Observation', 'id' => $id, 'status' => 'final',
        'code' => ['coding' => [['system' => 'http://hl7.org/fhir/uv/genomics-reporting/CodeSystem/tbd-codes-cs', 'code' => 'diagnostic-implication']]],
        'derivedFrom' => [['reference' => 'Observation/v1']],
        'component' => [loincPart('53037-8', ['valueCodeableConcept' => ['coding' => [['system' => 'http://loinc.org', 'code' => $code, 'display' => $text]]]])],
    ];
    $one = uploadFhir(fhirBundle(fhirVariant(), $implication('i1', 'LA6668-3', 'Pathogenic')));
    $two = uploadFhir(fhirBundle(fhirVariant(), $implication('i1', 'LA6668-3', 'Pathogenic'), $implication('i2', 'LA6675-8', 'Benign')));

    expect(stagedFor($one)->sole()->clinical_significance)->toBe('Pathogenic');
    expect(stagedFor($two)->sole()->clinical_significance)->toBeNull();
});

it('rejects an unusable file with a specific reason', function (mixed $content, string $reason) {
    $upload = uploadFhir(value($content));

    expect($upload->status)->toBe('failed')->and($upload->error_message)->toContain($reason);
    expect(json_encode([$upload->error_message, $upload->last_result]))->not->toContain('SecretVariantText');
    expect(stagedFor($upload))->toBeEmpty();
})->with([
    'not JSON' => ['<Bundle/>', 'JSON'],
    'not FHIR' => [['hello' => 'world'], 'resourceType'],
    'other resource' => [['resourceType' => 'SecretVariantText', 'id' => 'p'], 'Upload a Bundle'],
    'no variants' => [fn () => fhirBundle(['resourceType' => 'Patient', 'id' => 'p1']), '69548-6'],
]);

it('rejects an unsupported variant with a specific reason', function (Closure $variant, string $reason) {
    $upload = uploadFhir(fhirBundle($variant()));

    expect($upload->status)->toBe('failed');
    expect(json_encode($upload->last_result))->toContain($reason);
    expect(stagedFor($upload))->toBeEmpty();
})->with([
    'reported absent' => [fn () => fhirVariant([], loincValue('LA9634-2')), 'not reported as present'],
    'free-text result' => [fn () => fhirVariant([], ['valueCodeableConcept' => null, 'valueString' => 'Not detected']), 'not reported as present'],
    'entered in error' => [fn () => fhirVariant([], ['status' => 'entered-in-error']), 'not a final result'],
    'preliminary' => [fn () => fhirVariant([], ['status' => 'preliminary']), 'not a final result'],
    'no alleles' => [fn () => fhirVariant(['alt' => null]), 'alleles'],
    'no coordinate system' => [fn () => fhirVariant(['system' => null]), 'coordinate system'],
    'gene-level reference' => [fn () => fhirVariant(['refseq' => loincPart('48013-7', ['valueCodeableConcept' => ['coding' => [['code' => 'NG_017064.1']]]])]), 'reference sequence'],
    'build disagreement' => [fn () => fhirVariant(['assembly' => loincPart('62374-4', loincValue('LA26806-2'))]), 'disagree'],
    'chromosome disagreement' => [fn () => fhirVariant(['chromosome' => loincPart('48000-4', loincValue('LA21256-5'))]), 'disagree'],
    'bad frequency' => [fn () => fhirVariant(['af' => loincPart('81258-6', ['valueQuantity' => ['value' => 7]])]), 'frequency'],
]);

it('keeps the reasons for skipped variants through match, import and annotation', function () {
    $upload = uploadFhir(fhirBundle(
        fhirVariant(),
        fhirVariant([], ['id' => 'v2', 'status' => 'preliminary']),
        fhirVariant(['alt' => loincPart('69551-0', ['valueString' => '<SECRET>'])], ['id' => 'v3']),
        fhirVariant(['alt' => loincPart('69551-0', ['valueString' => str_repeat('C', 501)])], ['id' => 'v4']),
    ));
    $parse = $upload->last_result['parse'];

    expect($upload->last_result['operation'])->toBe('match_persons');
    expect($parse['skipped'])->toBe(3)->and($parse['errors'])->toHaveCount(3);
    expect(json_encode($parse))->toContain('Variant Observation 2: it is not a final result')->not->toContain('SECRET')->not->toContain('CCCC');

    ClinVarVariant::create([
        'variation_id' => '1', 'chromosome' => '1', 'position' => 1, 'reference_allele' => 'A',
        'alternate_allele' => 'T', 'genome_build' => 'GRCh37', 'clinical_significance' => 'Benign',
    ]);
    foreach (['import' => 'import_to_omop', 'annotate-clinvar' => 'annotate_clinvar', 'match-persons' => 'match_persons'] as $route => $operation) {
        $this->postJson("/api/genomics/uploads/{$upload->id}/{$route}")->assertOk();
        expect($upload->refresh()->last_result['operation'])->toBe($operation);
        expect($upload->last_result['parse'])->toBe($parse);
    }
});

it('refuses a file whose stated build contradicts the selected one', function () {
    $upload = uploadFhir(fhirBundle(fhirVariant()), ['genome_build' => 'GRCh38']);

    expect($upload->status)->toBe('failed')->and($upload->error_message)->toContain('GRCh37')->toContain('GRCh38');
});

it('never assigns several unidentified patients to the uploader-supplied sample', function () {
    $anonymous = fn (string $id, string $patient, int $position) => fhirVariant(
        ['range' => loincPart('81254-5', ['valueRange' => ['low' => ['value' => $position]]])],
        ['id' => $id, 'subject' => ['reference' => "Patient/{$patient}"], 'specimen' => null],
    );
    $sample = ['sample_id' => 'SYNTHETIC-FHIR-01'];

    $single = uploadFhir(fhirBundle($anonymous('v1', 'p1', 100), $anonymous('v2', 'p1', 200)), $sample);
    $several = uploadFhir(fhirBundle($anonymous('v1', 'p1', 100), $anonymous('v2', 'p2', 200)), $sample);

    expect(stagedFor($single)->pluck('patient_id')->unique()->all())->toBe([$this->patient->id]);
    expect(stagedFor($several)->pluck('patient_id')->filter())->toBeEmpty();
});
