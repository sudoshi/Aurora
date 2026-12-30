<?php

use App\Models\Clinical\ClinVarSyncLog;
use App\Models\Clinical\ClinVarVariant;
use App\Services\Genomics\Acmg\AcmgAutoEvidence;
use App\Services\Genomics\ClinVarSyncService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

// The empty member that closes every block-compressed file.
const BGZF_END = '1f8b08040000000000ff0600424302001b0003000000000000000000';

beforeEach(fn () => Http::preventStrayRequests());

function clinVarText(int $rows, string $significance = 'Pathogenic', string $reference = 'GRCh38'): string
{
    $text = "##fileformat=VCFv4.1\n##reference={$reference}\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n";
    for ($i = 1; $i <= $rows; $i++) {
        $text .= "7\t{$i}\t{$i}\tA\tG\t.\t.\tCLNSIG={$significance};GENEINFO=TESTGENEX:1\n";
    }

    return $text;
}

/** Compressed as NCBI publishes it: separate members that split lines, then an empty one. */
function clinVarFile(string $text): string
{
    return implode('', array_map(gzencode(...), str_split($text, 20000))).hex2bin(BGZF_END);
}

/** @param array<int, string> $names */
function clinVarNames(array $names = [], string $build = 'GRCh38'): string
{
    $text = "#AlleleID\tType\tName\tAssembly\tVariationID\n";
    foreach ($names as $id => $name) {
        $text .= "9\tsnv\tolder {$name}\tGRCh37\t{$id}\n9\tsnv\t{$name}\t{$build}\t{$id}\n";
    }

    return gzencode($text);
}

function serveClinVar(string $body): void
{
    Http::fake(['*/variant_summary.txt.gz' => fn () => Http::response(clinVarNames()), '*/clinvar.vcf.gz' => Http::response($body)]);
}

it('imports a whole block-compressed file and updates it on the next run', function () {
    Http::fake(['*/variant_summary.txt.gz' => fn () => Http::response(clinVarNames()), '*/clinvar.vcf.gz' => Http::sequence()
        ->push(clinVarFile(clinVarText(2500)))
        ->push(clinVarFile(clinVarText(2501, 'Benign')))]);
    $sync = app(ClinVarSyncService::class);

    expect($sync->sync())->toMatchArray(['inserted' => 2500, 'updated' => 0]);
    expect($sync->sync())->toMatchArray(['inserted' => 1, 'updated' => 2500]);
    expect(ClinVarVariant::where('clinical_significance', 'Benign')->where('genome_build', 'GRCh38')->count())->toBe(2501);
});

it('keeps the previous release when the new file is not whole', function (string $fault, string $reason) {
    serveClinVar(clinVarFile(clinVarText(3)));
    app(ClinVarSyncService::class)->sync();
    $temporary = glob(sys_get_temp_dir().'/clinvar_*');
    $before = DB::table('clinical.clinvar_variants')->orderBy('id')->get()->all();
    Http::swap(new Factory);

    $text = clinVarText(3000, 'Benign');
    $file = clinVarFile($text);
    serveClinVar(match ($fault) {
        'cut inside a block' => substr($file, 0, -100),
        'cut between blocks' => substr($file, 0, -28),
        'cut in plain gzip' => substr(gzencode($text), 0, -20),
        'damaged' => substr_replace($file, 'XXXX', intdiv(strlen($file), 2), 4),
        'text after the end' => $file.'<html>',
        'last line unfinished' => clinVarFile(rtrim($text)),
        'row missing columns' => clinVarFile($text."7\t5000\t5000\tA\n"),
        'no column header' => clinVarFile(str_replace('#CHROM', '##CHROM', $text)),
        'other build' => clinVarFile(clinVarText(3000, 'Benign', 'GRCh37')),
        'no variants' => clinVarFile(clinVarText(0)),
    });

    expect(fn () => app(ClinVarSyncService::class)->sync())->toThrow(RuntimeException::class, $reason);
    expect(DB::table('clinical.clinvar_variants')->orderBy('id')->get()->all())->toEqual($before);
    expect(ClinVarSyncLog::latest('id')->first())->status->toBe('failed')->error_message->toContain($reason);
    expect(glob(sys_get_temp_dir().'/clinvar_*'))->toBe($temporary);
})->with([
    ['cut inside a block', 'incomplete'],
    ['cut between blocks', 'incomplete'],
    ['cut in plain gzip', 'incomplete'],
    ['damaged', 'damaged'],
    ['text after the end', 'damaged'],
    ['last line unfinished', 'middle of a line'],
    ['row missing columns', 'not a valid VCF'],
    ['no column header', 'not a valid VCF'],
    ['other build', 'not for GRCh38'],
    ['no variants', 'no usable variants'],
]);

it('writes only what changed, retires what is gone and restores what comes back', function () {
    Http::fake([
        '*/variant_summary.txt.gz' => Http::sequence()
            ->push(clinVarNames([1 => 'NM_1.1(TESTGENEX):c.1A>G (p.Met1Val)']))
            ->push(clinVarNames([1 => 'NM_1.2(TESTGENEX):c.1A>G (p.Met1Val)']))
            ->push(clinVarNames([1 => 'NM_1.2(TESTGENEX):c.1A>G (p.Met1Val)'])),
        '*/clinvar.vcf.gz' => Http::sequence()
            ->push(clinVarFile(clinVarText(4)))->push(clinVarFile(clinVarText(3)))->push(clinVarFile(clinVarText(4))),
    ]);
    $sync = app(ClinVarSyncService::class);
    $first = $sync->sync()['log_id'];
    expect(ClinVarVariant::where('position', 1)->value('name'))->toBe('NM_1.1(TESTGENEX):c.1A>G (p.Met1Val)');

    $second = $sync->sync();
    expect($second)->toMatchArray(['inserted' => 0, 'updated' => 1, 'retired' => 1]);
    expect(ClinVarVariant::orderBy('position')->pluck('last_sync_id')->all())->toBe([$second['log_id'], $first, $first, $first]);
    expect(ClinVarVariant::current()->count())->toBe(3);

    expect($sync->sync())->toMatchArray(['inserted' => 0, 'updated' => 1, 'retired' => 0]);
    expect(ClinVarVariant::current()->count())->toBe(4);
});

it('keeps one row for a repeated variant and every character of its text', function () {
    $text = clinVarText(1, 'Benign')
        ."7\t1\t7\tA\tG\t.\t.\tCLNSIG=Pathogenic;CLNDN=Back\\slash_and_\\N|other;GENEINFO=TESTGENEX:1\n"
        ."chr8\t5\t8\tA\tG,T\t.\t.\tCLNSIG=Benign\n";
    serveClinVar(clinVarFile($text));

    expect(app(ClinVarSyncService::class)->sync())->toMatchArray(['inserted' => 1, 'skipped' => 1]);
    expect(ClinVarVariant::sole())->variation_id->toBe('7')->disease_name->toBe('Back\\slash and \\N; other')->gene_symbol->toBe('TESTGENEX');
});

it('keeps the previous release when the names cannot be read', function (string $body, string $reason) {
    Http::fake(['*/variant_summary.txt.gz' => Http::response($body), '*/clinvar.vcf.gz' => Http::response(clinVarFile(clinVarText(3)))]);
    expect(fn () => app(ClinVarSyncService::class)->sync())->toThrow(RuntimeException::class, $reason);
    expect(ClinVarVariant::count())->toBe(0);
})->with([
    'not the summary' => [fn () => gzencode("one\ttwo\n"), 'no variant names'],
    'damaged row' => [fn () => gzencode("#Name\tAssembly\tVariationID\na\tGRCh38\n"), 'damaged row'],
    'cut short' => [fn () => substr(clinVarNames([1 => 'a']), 0, -9), 'incomplete'],
]);

it('finds PS1 evidence through the protein change in the ClinVar title', function () {
    Http::fake([
        '*/variant_summary.txt.gz' => Http::response(clinVarNames([2 => 'NM_1.1(TESTGENEX):c.6G>T (p.Met2Ile)'])),
        '*/clinvar.vcf.gz' => Http::response(clinVarFile(clinVarText(2))),
    ]);
    app(ClinVarSyncService::class)->sync();
    expect(app(AcmgAutoEvidence::class)->fromClinVar('TESTGENEX', 'p.Met2Ile'))->toHaveCount(1)
        ->{0}->toMatchArray(['code' => 'PS1', 'evidence_value' => 'ClinVar pathogenic NM_1.1(TESTGENEX):c.6G>T (p.Met2Ile) (VID 2)']);
});

it('refreshes the table statistics after an import, so searches stay fast', function () {
    $statements = [];
    DB::listen(function ($query) use (&$statements) {
        $statements[] = $query->sql;
    });
    serveClinVar(clinVarFile(clinVarText(3)));
    app(ClinVarSyncService::class)->sync();

    expect(array_filter($statements, fn (string $sql) => str_contains($sql, 'ANALYZE clinical.clinvar_variants')))->toHaveCount(1);
});

it('stays offline in a synthetic site until the operator connects it', function () {
    serveClinVar(clinVarFile(clinVarText(2)));
    config(['beta.synthetic' => true]);
    expect(fn () => app(ClinVarSyncService::class)->sync())->toThrow(RuntimeException::class, 'not connected');
    Http::assertNothingSent();
    config(['beta.clinvar_connected' => true]);
    expect(app(ClinVarSyncService::class)->sync())->toMatchArray(['inserted' => 2]);
});

it('counts the table a fixed number of times however large the file is', function () {
    serveClinVar(clinVarFile(clinVarText(5000)));
    $counts = 0;
    DB::listen(function ($query) use (&$counts) {
        $counts += (int) str_contains($query->sql, 'count(*)');
    });

    app(ClinVarSyncService::class)->sync();

    expect($counts)->toBe(2);
});

it('refuses the PAPU file and asks for a full sync', function () {
    Http::fake();

    expect(fn () => app(ClinVarSyncService::class)->sync(true))->toThrow(InvalidArgumentException::class, 'full ClinVar sync');
    $this->artisan('genomics:sync-clinvar --papu-only')->expectsOutputToContain('full ClinVar sync')->assertFailed();

    Http::assertNothingSent();
    expect(ClinVarSyncLog::count())->toBe(0);
});
