<?php

use App\Models\Clinical\ClinVarSyncLog;
use App\Models\Clinical\ClinVarVariant;
use App\Models\Clinical\GenomicUpload;
use App\Models\Clinical\GenomicVariant;
use App\Models\Clinical\VariantCanonicalId;
use App\Models\User;
use App\Services\Genomics\Acmg\AcmgAutoEvidence;
use App\Services\Genomics\ClinVarAnnotationService;
use App\Services\Genomics\ClinVarSyncService;
use App\Services\Genomics\GenomicUploadIngestionService;
use App\Services\Genomics\Reanalysis\ReanalysisService;
use App\Services\Genomics\Reanalysis\VariantCanonicalizer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/**
 * Loads one synthetic release per call at the current test time.
 *
 * @param  array<int, array{0: string, 1: string}>  $alleles  position => [ref, alt]
 */
function loadRelease(array $alleles): array
{
    $text = "##reference=GRCh38\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n";
    foreach ($alleles as $position => [$ref, $alt]) {
        $text .= "7\t{$position}\t{$position}\t{$ref}\t{$alt}\t.\t.\tCLNSIG=Pathogenic;GENEINFO=TESTGENEX:1\n";
    }
    Http::swap(new Factory);
    Http::fake(['*/variant_summary.txt.gz' => fn () => Http::response(gzencode("#Name\tAssembly\tVariationID\n")), 'ftp.ncbi.nlm.nih.gov/*' => Http::response(gzencode($text))]);

    return app(ClinVarSyncService::class)->sync();
}

function clinVarCurrencyRow(array $attributes = []): ClinVarVariant
{
    return ClinVarVariant::create([
        'variation_id' => '900', 'chromosome' => '7', 'position' => 900, 'reference_allele' => 'A', 'alternate_allele' => 'G',
        'genome_build' => 'GRCh38', 'gene_symbol' => 'TESTGENEX', 'hgvs' => 'NP_000000.1:p.Arg175His',
        'clinical_significance' => 'Pathogenic', 'is_pathogenic' => true, ...$attributes,
    ])->refresh();
}

it('skips and counts alleles it cannot store whole, and never matches a shortened one', function () {
    $exact = str_repeat('A', 500);
    $patient = GenomicVariant::factory()->create([
        'chromosome' => '7', 'position' => 20, 'ref_allele' => $exact, 'alt_allele' => 'G',
        'genome_build' => 'GRCh38', 'clinical_significance' => null,
    ]);

    $result = loadRelease([10 => [$exact, 'G'], 20 => [$exact.'C', 'G'], 30 => ['A', $exact.'T'], 40 => ['A', 'C,G']]);

    expect($result)->toMatchArray(['inserted' => 1, 'updated' => 0, 'skipped' => 3]);
    expect(ClinVarSyncLog::sole()->variants_skipped)->toBe(3);
    expect(ClinVarVariant::sole())->position->toBe(10)->reference_allele->toBe($exact);
    app(ClinVarAnnotationService::class)->annotateAll();
    expect($patient->refresh()->clinical_significance)->toBeNull();
});

it('retires withdrawn variants without deleting them, and restores one that returns', function () {
    // A retry in the same second must still be a distinct release.
    $this->freezeTime();
    $other = clinVarCurrencyRow(['genome_build' => 'GRCh37']);
    loadRelease([10 => ['A', 'G'], 20 => ['A', 'G']]);

    expect(loadRelease([10 => ['A', 'G']]))->toMatchArray(['updated' => 0, 'retired' => 1]);
    expect(ClinVarSyncLog::latest('id')->first()->variants_retired)->toBe(1);
    expect(ClinVarVariant::where('genome_build', 'GRCh38')->pluck('is_current', 'position')->all())->toBe([10 => true, 20 => false]);
    expect($other->refresh()->is_current)->toBeTrue();

    expect(loadRelease([10 => ['A', 'G'], 20 => ['A', 'G']]))->toMatchArray(['inserted' => 0, 'retired' => 0]);
    expect(ClinVarVariant::where('genome_build', 'GRCh38')->current()->count())->toBe(2);
});

it('retires nothing when a release is implausibly small', function () {
    loadRelease([10 => ['A', 'G'], 20 => ['A', 'G'], 30 => ['A', 'G']]);

    expect(fn () => loadRelease([10 => ['A', 'G']]))->toThrow(RuntimeException::class, 'only 1 usable');
    expect(ClinVarVariant::current()->count())->toBe(3);
});

it('uses only current variants wherever ClinVar is matched', function (bool $current) {
    clinVarCurrencyRow(['is_current' => $current]);
    $upload = GenomicUpload::factory()->create();
    $place = ['chromosome' => '7', 'position' => 900, 'ref_allele' => 'A', 'alt_allele' => 'G', 'genome_build' => 'GRCh38', 'clinical_significance' => null];
    [$byPatient, $byAll, $reanalyzed] = GenomicVariant::factory()->count(3)->create($place)->all();
    $uploaded = GenomicVariant::factory()->create([...$place, 'source_type' => 'upload', 'source_id' => (string) $upload->id]);
    VariantCanonicalId::factory()->create([
        'genomic_variant_id' => $reanalyzed->id, 'clinvar_variation_id' => '900', 'baseline_significance' => 'Uncertain significance',
    ]);
    User::factory()->create();

    expect(app(GenomicUploadIngestionService::class)->annotateClinVar($upload)['annotated'])->toBe((int) $current);
    expect(app(ClinVarAnnotationService::class)->annotateByPatient($byPatient->patient_id)['annotated'])->toBe((int) $current);
    app(ClinVarAnnotationService::class)->annotateAll();
    expect($byAll->refresh()->clinical_significance)->toBe($current ? 'Pathogenic' : null);
    expect(app(VariantCanonicalizer::class)->canonicalize($uploaded->refresh())->clinvar_variation_id)->toBe($current ? '900' : null);
    expect(app(ReanalysisService::class)->run())->toBe((int) $current);
    expect(app(AcmgAutoEvidence::class)->fromClinVar('TESTGENEX', 'p.Arg175His'))->toHaveCount((int) $current);
})->with(['current' => [true], 'withdrawn' => [false]]);

it('migrates and rolls back without losing a row', function () {
    $migration = require database_path('migrations/2026_12_29_190000_track_current_clinvar_variants.php');
    clinVarCurrencyRow();
    clinVarCurrencyRow(['position' => 901, 'is_current' => false]);
    clinVarCurrencyRow(['position' => 902, 'reference_allele' => str_repeat('A', 500)]);
    $columns = ['id', 'position', 'reference_allele', 'clinical_significance'];
    $before = DB::table('clinical.clinvar_variants')->orderBy('id')->get($columns)->all();

    $migration->down();
    expect(DB::table('clinical.clinvar_variants')->orderBy('id')->get($columns)->all())->toEqual($before);

    $migration->up();
    expect(DB::table('clinical.clinvar_variants')->orderBy('id')->get($columns)->all())->toEqual($before);
    // An allele of exactly 500 may have been cut short, so it waits for the next sync.
    expect(ClinVarVariant::pluck('is_current', 'position')->all())->toEqual([900 => true, 901 => true, 902 => false]);
});
