<?php

use App\Models\Clinical\ClinVarSyncLog;
use App\Models\Clinical\ClinVarVariant;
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

function serveClinVar(string $body): void
{
    Http::fake(['ftp.ncbi.nlm.nih.gov/*' => Http::response($body)]);
}

it('imports a whole block-compressed file and updates it on the next run', function () {
    Http::fake(['ftp.ncbi.nlm.nih.gov/*' => Http::sequence()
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
