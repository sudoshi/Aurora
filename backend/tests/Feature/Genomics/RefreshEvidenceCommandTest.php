<?php

use App\Models\Clinical\ClinVarSyncLog;
use App\Models\Clinical\ClinVarVariant;
use App\Models\Clinical\GenomicVariant;
use App\Services\Genomics\ClinVarSyncService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

const SYNTHETIC_CLINVAR = "##fileformat=VCFv4.1\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"
    ."7\t1000\t900001\tA\tG\t.\t.\tCLNSIG=Pathogenic;GENEINFO=TESTGENEX:1;CLNREVSTAT=reviewed_by_expert_panel\n";

beforeEach(function () {
    config(['services.oncokb.token' => null]);
    Http::preventStrayRequests();
});

function fakeClinVar(string $body = SYNTHETIC_CLINVAR, int $status = 200): void
{
    Http::fake(['*/variant_summary.txt.gz' => fn () => Http::response(gzencode("#Name\tAssembly\tVariationID\n")), 'ftp.ncbi.nlm.nih.gov/*' => Http::response($status === 200 ? gzencode($body) : $body, $status)]);
}

function clinVarSyncedAt(DateTimeInterface $finishedAt, array $attributes = []): void
{
    ClinVarSyncLog::create([
        'genome_build' => 'GRCh38', 'papu_only' => false, 'status' => 'completed',
        'started_at' => $finishedAt, 'finished_at' => $finishedAt, ...$attributes,
    ]);
}

it('stores the scheduled sync under GRCh38, so it annotates matching patient variants', function () {
    fakeClinVar();
    $variant = GenomicVariant::factory()->create([
        'chromosome' => '7', 'position' => 1000, 'ref_allele' => 'A', 'alt_allele' => 'G',
        'genome_build' => 'GRCh38', 'clinical_significance' => null,
    ]);

    $this->artisan('genomics:refresh-evidence')->assertSuccessful();

    expect(ClinVarVariant::pluck('genome_build')->all())->toBe(['GRCh38']);
    expect(ClinVarSyncLog::sole())->genome_build->toBe('GRCh38')->papu_only->toBeFalse()->source_url->toEndWith('/vcf_GRCh38/clinvar.vcf.gz')->status->toBe('completed');
    expect($variant->refresh()->clinical_significance)->toBe('Pathogenic');
});

it('syncs again once the last usable sync is due', function (string $finished, array $attributes) {
    clinVarSyncedAt(now()->modify($finished), $attributes);
    expect(ClinVarSyncLog::count())->toBe(1);
    fakeClinVar();

    $this->artisan('genomics:refresh-evidence')->assertSuccessful();

    Http::assertSentCount(2);
})->with([
    'forty days old' => ['-40 days', []],
    'finished ten minutes into last week\'s run' => ['-1 week +10 minutes', []],
    'recent but stored under the wrong build' => ['-1 day', ['genome_build' => '1']],
    'recent but only the old PAPU file' => ['-1 day', ['papu_only' => true]],
    'recent but failed' => ['-1 day', ['status' => 'failed']],
]);

it('does not download again after a recent sync unless forced', function () {
    clinVarSyncedAt(now()->subDays(2));
    fakeClinVar();

    $this->artisan('genomics:refresh-evidence')->expectsOutputToContain('ClinVar sync skipped')->assertSuccessful();
    Http::assertNothingSent();

    $this->artisan('genomics:refresh-evidence --force')->assertSuccessful();
    Http::assertSentCount(2);
});

it('exits with a failure and stays due when ClinVar cannot be loaded', function (string $body, int $status) {
    fakeClinVar($body, $status);

    $this->artisan('genomics:refresh-evidence')->expectsOutputToContain('ClinVar sync failed')->assertFailed();
    $this->artisan('genomics:refresh-evidence')->assertFailed();

    // Two runs. An unreadable first file is found only after both are here.
    Http::assertSentCount($status === 200 ? 4 : 2);
    expect(ClinVarSyncLog::pluck('status')->unique()->all())->toBe(['failed']);
})->with([
    'server error' => ['down', 503],
    'no variants in the file' => ['<html>Maintenance</html>', 200],
]);

it('makes no request and changes nothing in the synthetic beta', function () {
    config(['beta.synthetic' => true, 'services.oncokb.token' => 'synthetic-token']);
    Http::fake();

    $this->artisan('genomics:refresh-evidence --force')->expectsOutputToContain('skipped')->assertSuccessful();
    expect(fn () => app(ClinVarSyncService::class)->sync())->toThrow(RuntimeException::class);

    Http::assertNothingSent();
    expect(ClinVarSyncLog::count())->toBe(0);
});

it('refuses to label the GRCh38 file as another build', function () {
    Http::fake();

    expect(fn () => app(ClinVarSyncService::class)->sync(build: 'GRCh37'))->toThrow(InvalidArgumentException::class);
    Http::assertNothingSent();
    expect(ClinVarSyncLog::count())->toBe(0);
});
