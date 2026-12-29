<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\ClinVarVariant;
use App\Models\Clinical\GenomicUpload;
use App\Models\Clinical\GenomicVariant;
use App\Models\DiagnosticOdyssey;
use App\Models\User;
use App\Services\Beacon\BeaconService;
use App\Services\Discovery\DiscoveryChannel;
use App\Services\Genomics\ClinVarAnnotationService;
use App\Services\Genomics\Reanalysis\VariantCanonicalizer;
use App\Services\Matchmaker\MmeProfileSerializer;
use Database\Factories\DiscoveryConsentEventFactory;
use Database\Seeders\SuperuserSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

beforeEach(function () {
    app(SuperuserSeeder::class)->run();
    $this->actingAs(User::where('email', 'admin@acumenus.net')->first(), 'sanctum');
    $this->patient = ClinicalPatient::factory()->create(['mrn' => 'SYNTHETIC-BUILD-01']);
    fakeIsolatedLocalDisk('genome-build-safety');
    ClinVarVariant::create([
        'variation_id' => '1', 'chromosome' => '7', 'position' => 1000, 'reference_allele' => 'A',
        'alternate_allele' => 'T', 'genome_build' => 'GRCh38', 'clinical_significance' => 'Pathogenic',
    ]);
});

function uploadBuildFile(string $content, string $format, ?string $build = null): GenomicUpload
{
    $id = test()->postJson('/api/genomics/uploads', array_filter([
        'file' => UploadedFile::fake()->createWithContent("synthetic.{$format}", $content),
        'file_format' => $format, 'genome_build' => $build, 'sample_id' => 'SYNTHETIC-BUILD-01',
    ]))->assertCreated()->json('data.id');

    return GenomicUpload::findOrFail($id);
}

function buildVcf(string $header = ''): string
{
    return "##fileformat=VCFv4.2\n{$header}#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n7\t1000\t.\tA\tT\t.\tPASS\t.\n";
}

it('keeps an unidentified build unknown and withholds GRCh38 knowledge from it', function () {
    $upload = uploadBuildFile(buildVcf(), 'vcf');
    expect($upload->genome_build)->toBeNull();
    $this->postJson("/api/genomics/uploads/{$upload->id}/import")->assertOk();
    $this->postJson("/api/genomics/uploads/{$upload->id}/annotate-clinvar")->assertOk()
        ->assertJsonPath('data.result.annotated', 0)->assertJsonPath('data.result.build_unconfirmed', 1);
    app(ClinVarAnnotationService::class)->annotateAll();

    $variant = GenomicVariant::where('patient_id', $this->patient->id)->sole();
    expect($variant->genome_build)->toBeNull()->and($variant->clinical_significance)->toBeNull();

    Http::fake();
    $canonical = app(VariantCanonicalizer::class)->canonicalize($variant);
    expect($canonical->baseline_significance)->toBeNull()->and($canonical->refresh()->assembly)->toBeNull();

    config(['services.beacon.k_anonymity' => 1]);
    DiscoveryConsentEventFactory::optIn($variant, DiscoveryChannel::BEACON);
    $beacon = fn (array $extra) => app(BeaconService::class)
        ->queryGVariants(['referenceName' => '7', 'start' => 999] + $extra, 'boolean')['responseSummary']['exists'];
    expect($beacon(['assemblyId' => 'GRCh38']))->toBeFalse()->and($beacon([]))->toBeTrue();

    $odyssey = DiagnosticOdyssey::factory()->create(['patient_id' => $this->patient->id]);
    $variant->update(['gene' => 'TESTGENEX']);
    expect(app(MmeProfileSerializer::class)->serialize($odyssey)['patient']['genomicFeatures'])
        ->toBe([['gene' => ['id' => 'TESTGENEX']]]);
});

it('identifies the build from VCF headers', function (string $header, ?string $expected) {
    expect(uploadBuildFile(buildVcf($header), 'vcf')->genome_build)->toBe($expected);
})->with([
    'reference path' => ["##reference=file:///refs/hs37d5.fa\n", 'GRCh37'],
    'contig assembly' => ["##contig=<ID=chr7,assembly=hg38>\n", 'GRCh38'],
    'contig length' => ["##contig=<ID=7,length=159138663>\n", 'GRCh37'],
    'unrelated length' => ["##contig=<ID=7,length=12345>\n", null],
]);

it('identifies the build from a MAF column', function () {
    $maf = "Hugo_Symbol\tNCBI_Build\tChromosome\tStart_Position\tReference_Allele\tTumor_Seq_Allele2\nBRAF\t37\t7\t1000\tA\tT\n";
    expect(uploadBuildFile($maf, 'maf')->genome_build)->toBe('GRCh37');
});

it('refuses contradictory or unsupported builds', function (string $header, ?string $selected, string $reason) {
    $upload = uploadBuildFile(buildVcf($header), 'vcf', $selected);
    expect($upload->status)->toBe('failed')->and($upload->error_message)->toContain($reason);
    expect(json_encode([$upload->error_message, $upload->last_result]))->not->toContain('SECRETBUILD');
})->with([
    'selected differs' => ["##reference=GRCh37.fa\n", 'GRCh38', 'GRCh37'],
    'header disagrees with itself' => ["##reference=GRCh37.fa\n##contig=<ID=7,assembly=GRCh38>\n", null, 'more than one'],
    'other assembly' => ["##contig=<ID=7,assembly=SECRETBUILD>\n", null, 'only GRCh37 and GRCh38'],
]);
