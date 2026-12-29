<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\ClinVarVariant;
use App\Models\Clinical\GenomicUpload;
use App\Models\Clinical\GenomicUploadVariant;
use App\Models\Clinical\GenomicVariant;
use App\Models\User;
use App\Services\Genomics\ClinVarAnnotationService;
use App\Services\Genomics\GenomicUploadIngestionService;
use Database\Seeders\SuperuserSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

beforeEach(function () {
    app(SuperuserSeeder::class)->run();
    $this->admin = User::where('email', 'admin@acumenus.net')->first();
    $this->patient = ClinicalPatient::factory()->create(['mrn' => 'SYNTHETIC-GX-01']);
    $this->service = app(GenomicUploadIngestionService::class);
    fakeIsolatedLocalDisk('genomic-upload-safety');
});

/** @param list<string> $rows tab-separated VCF rows without sample columns */
function stagedUpload(array $rows, array $attributes = []): GenomicUpload
{
    $path = 'genomic-uploads/'.uniqid().'.vcf';
    Storage::disk('local')->put($path, implode("\n", [
        '##fileformat=VCFv4.2', "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO", ...$rows,
    ])."\n");
    $upload = GenomicUpload::factory()->create(array_merge([
        'stored_path' => $path, 'original_filename' => 'synthetic.vcf', 'file_format' => 'vcf',
        'genome_build' => 'GRCh38', 'sample_id' => 'SYNTHETIC-GX-01',
    ], $attributes));
    app(GenomicUploadIngestionService::class)->processUpload($upload);

    return $upload->refresh();
}

function clinVarRow(string $build, string $significance): void
{
    ClinVarVariant::create([
        'variation_id' => "S-{$build}", 'chromosome' => '7', 'position' => 1000, 'reference_allele' => 'A',
        'alternate_allele' => 'T', 'genome_build' => $build, 'clinical_significance' => $significance,
    ]);
}

it('never annotates a variant from a different genome build', function () {
    clinVarRow('GRCh38', 'Pathogenic');
    $upload = stagedUpload(["7\t1000\t.\tA\tT\t.\tPASS\t."], ['genome_build' => 'hg19']);
    $this->service->importUpload($upload);

    expect($this->service->annotateClinVar($upload)['annotated'])->toBe(0);
    app(ClinVarAnnotationService::class)->annotateByPatient($this->patient->id);
    app(ClinVarAnnotationService::class)->annotateAll();
    $variant = GenomicVariant::where('patient_id', $this->patient->id)->sole();
    expect($variant->clinical_significance)->toBeNull();
    expect($variant->genome_build)->toBe('GRCh37');

    clinVarRow('GRCh37', 'Benign');
    expect($this->service->annotateClinVar($upload)['annotated'])->toBe(1);
    expect($variant->refresh()->clinical_significance)->toBe('Benign');
});

it('stores long ClinVar classifications and keeps them on re-import', function () {
    $long = 'Conflicting classifications of pathogenicity';
    clinVarRow('GRCh38', $long);
    $upload = stagedUpload(["7\t1000\t.\tA\tT\t.\tPASS\t."]);
    $this->service->importUpload($upload);
    $this->service->annotateClinVar($upload);
    $this->service->importUpload($upload->refresh());

    expect(GenomicVariant::where('patient_id', $this->patient->id)->sole()->clinical_significance)->toBe($long);
});

it('rejects alleles it would have to truncate and skips spanning-deletion markers', function () {
    $upload = stagedUpload([
        "7\t1000\t.\tA\tT,*\t.\tPASS\t.",
        "7\t2000\t.\tA\t".str_repeat('C', 501)."\t.\tPASS\t.",
    ]);

    expect(GenomicUploadVariant::where('genomic_upload_id', $upload->id)->pluck('alternate_allele')->all())->toBe(['T']);
    expect($upload->last_result['operation'])->toBe('match_persons');
    expect($upload->last_result['parse'])->toEqual(['skipped' => 2, 'duplicates' => 0, 'errors' => [
        'Alternate alleles marked "*" belong to a deletion on another row and were skipped.',
        'Line 4: allele exceeds the supported length.',
    ]]);
});

it('does not report an import as complete when variants were left behind', function () {
    $upload = stagedUpload(["7\t1000\t.\tA\tT\t.\tPASS\t.", "7\t2000\t.\tC\tG\t.\tPASS\t."]);
    GenomicUploadVariant::where('genomic_upload_id', $upload->id)->where('position', 2000)
        ->update(['patient_id' => null, 'mapping_status' => 'review']);

    $this->service->importUpload($upload);

    expect($upload->refresh()->status)->toBe('review');
    expect($upload->mapped_variants)->toBe(1);
    expect($upload->unmapped_variants)->toBe(1);
});

it('does not expose database errors or patient values in the upload status', function () {
    // A 201-character sample id overflows its column and fails inside PostgreSQL.
    $sample = 'SECRET-'.str_repeat('X', 201);
    Storage::disk('local')->put('genomic-uploads/bad.csv', "chrom,pos,ref,alt,sample_id\n7,1000,A,T,{$sample}\n");
    $upload = GenomicUpload::factory()->create([
        'stored_path' => 'genomic-uploads/bad.csv', 'original_filename' => 'bad.csv', 'file_format' => 'csv',
    ]);

    $this->service->processUpload($upload);

    $exposed = json_encode([$upload->refresh()->error_message, $upload->last_result]);
    expect($upload->status)->toBe('failed');
    expect($exposed)->not->toContain('SQLSTATE')->not->toContain('SECRET');
});

it('keeps the parse outcome when matching fails afterwards', function () {
    GenomicUploadVariant::updating(fn () => throw new LogicException('SECRET'));
    $upload = stagedUpload(["7\t1000\t.\tA\tT\t.\tPASS\t.", "7\tbad\t.\tA\tT\t.\tPASS\t."]);
    GenomicUploadVariant::flushEventListeners();

    expect($upload->status)->toBe('failed')->and($upload->last_result['operation'])->toBe('match_persons');
    expect($upload->last_result['parse']['skipped'])->toBe(1);
    expect($upload->last_result['parse']['errors'])->toBe(['Line 4: invalid VCF position.']);
    expect(json_encode($upload->last_result))->not->toContain('SECRET');
});

it('does not infer homozygosity from a half-missing genotype', function () {
    $path = 'genomic-uploads/half.vcf';
    Storage::disk('local')->put($path, "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS1\n7\t1000\t.\tA\tT\t.\tPASS\t.\tGT\t1/.\n");
    $upload = GenomicUpload::factory()->create(['stored_path' => $path, 'original_filename' => 'half.vcf', 'file_format' => 'vcf']);
    $this->service->processUpload($upload);

    expect(GenomicUploadVariant::where('genomic_upload_id', $upload->id)->sole()->zygosity)->toBeNull();
});

it('validates upload build, size and file type', function (array $input, string $field) {
    $this->actingAs($this->admin, 'sanctum')->postJson('/api/genomics/uploads', array_merge([
        'file' => UploadedFile::fake()->create('synthetic.vcf', 1), 'file_format' => 'vcf',
    ], $input))->assertStatus(422)->assertJsonValidationErrors($field);
})->with([
    'unknown build' => [['genome_build' => 'GRCh99'], 'genome_build'],
    'long sample id' => [['sample_id' => str_repeat('x', 201)], 'sample_id'],
    'too large' => [fn () => ['file' => UploadedFile::fake()->create('synthetic.vcf', 51201)], 'file'],
    'wrong type' => [fn () => ['file' => UploadedFile::fake()->create('synthetic.exe', 1)], 'file'],
]);

it('stores the canonical genome build', function () {
    $this->actingAs($this->admin, 'sanctum')->postJson('/api/genomics/uploads', [
        'file' => UploadedFile::fake()->create('synthetic.vcf.gz', 1), 'file_format' => 'vcf', 'genome_build' => 'hg19',
    ])->assertCreated()->assertJsonPath('data.genome_build', 'GRCh37');
});

it('lets only the uploader or an administrator delete an upload', function () {
    $owner = User::factory()->create();
    $upload = GenomicUpload::factory()->create(['uploaded_by' => $owner->id]);
    $url = "/api/genomics/uploads/{$upload->id}";

    $this->actingAs(User::factory()->create(), 'sanctum')->deleteJson($url)->assertForbidden();
    expect(GenomicUpload::find($upload->id))->not->toBeNull();
    $this->actingAs($owner, 'sanctum')->deleteJson($url)->assertOk();
});
