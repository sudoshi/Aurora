<?php

use App\Models\Clinical\ClinGenGeneValidity;
use App\Models\Clinical\GenomicVariant;
use App\Models\Clinical\KbChangeAlert;
use App\Models\PatientTask;
use Database\Seeders\SuperuserSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

beforeEach(function () {
    app(SuperuserSeeder::class)->run();
    config(['services.clingen_gdv.csv_url' => 'https://clingen.test/gdv.csv']);
});

/** @param array<string, string> $rows classification => mode of inheritance */
function gdvCsv(array $rows, string $date = '2024-08-29T17:00:00.000Z'): string
{
    $csv = '"GENE SYMBOL","GENE ID (HGNC)","DISEASE LABEL","DISEASE ID (MONDO)","MOI","SOP","CLASSIFICATION","ONLINE REPORT","CLASSIFICATION DATE","GCEP"'."\n";
    foreach ($rows as $classification => $moi) {
        $csv .= '"TESTGENEX","HGNC:99999","Test disease","MONDO:0000001","'.$moi.'","SOP10","'.$classification.'","https://x/","'.$date.'","Test GCEP"'."\n";
    }

    return $csv;
}

function trackedGene(string $baseline): GenomicVariant
{
    ClinGenGeneValidity::create(['gene_symbol' => 'TESTGENEX', 'disease_label' => 'Test disease', 'classification' => $baseline, 'baseline_classification' => $baseline]);

    return GenomicVariant::factory()->create(['gene' => 'TESTGENEX']);
}

function gdvAlerts(): int
{
    return KbChangeAlert::where('source', 'clingen_gdv')->count();
}

function fakeGdvCsv(string $classification): void
{
    $csv = gdvCsv([$classification => 'AD']);
    Http::fake(['clingen.test/*' => Http::response($csv, 200)]);
}

it('raises a high-severity gdv alert when a gene is upgraded Limited -> Definitive', function () {
    $variant = GenomicVariant::factory()->create(['gene' => 'TESTGENEX']);
    ClinGenGeneValidity::create(['gene_symbol' => 'TESTGENEX', 'disease_label' => 'Test disease', 'classification' => 'Limited', 'baseline_classification' => 'Limited']);
    fakeGdvCsv('Definitive');

    $this->artisan('genomics:reanalyze-gene-validity')->assertSuccessful();

    $alert = KbChangeAlert::where('source', 'clingen_gdv')->where('patient_id', $variant->patient_id)->first();
    expect($alert)->not->toBeNull();
    expect($alert->from_bucket)->toBe('Limited');
    expect($alert->to_bucket)->toBe('Definitive');
    expect($alert->severity)->toBe('high');
    expect(ClinGenGeneValidity::where('gene_symbol', 'TESTGENEX')->first()->baseline_classification)->toBe('Definitive');
});

it('is idempotent — a second run raises no new alert', function () {
    $variant = GenomicVariant::factory()->create(['gene' => 'TESTGENEX']);
    ClinGenGeneValidity::create(['gene_symbol' => 'TESTGENEX', 'disease_label' => 'Test disease', 'classification' => 'Limited', 'baseline_classification' => 'Limited']);
    fakeGdvCsv('Definitive');
    $this->artisan('genomics:reanalyze-gene-validity')->assertSuccessful();
    $this->artisan('genomics:reanalyze-gene-validity')->assertSuccessful();
    expect(KbChangeAlert::where('source', 'clingen_gdv')->where('patient_id', $variant->patient_id)->count())->toBe(1);
});

it('raises nothing when the classification is unchanged', function () {
    GenomicVariant::factory()->create(['gene' => 'TESTGENEX']);
    ClinGenGeneValidity::create(['gene_symbol' => 'TESTGENEX', 'disease_label' => 'Test disease', 'classification' => 'Definitive', 'baseline_classification' => 'Definitive']);
    fakeGdvCsv('Definitive');
    $this->artisan('genomics:reanalyze-gene-validity')->assertSuccessful();
    expect(KbChangeAlert::where('source', 'clingen_gdv')->count())->toBe(0);
});

it('changes nothing and exits with a failure when the refresh fails, then recovers on the next run', function () {
    trackedGene('Limited');
    $before = ClinGenGeneValidity::where('gene_symbol', 'TESTGENEX')->first()->getAttributes();
    Http::fake(['clingen.test/*' => Http::sequence()->push('down', 503)->push(gdvCsv(['Definitive' => 'AD']))]);

    $this->artisan('genomics:reanalyze-gene-validity')->expectsOutputToContain('HTTP 503')->assertFailed();
    expect(gdvAlerts())->toBe(0);
    expect(PatientTask::where('title', 'like', '%TESTGENEX%')->count())->toBe(0);
    expect(ClinGenGeneValidity::where('gene_symbol', 'TESTGENEX')->first()->getAttributes())->toBe($before);

    $this->artisan('genomics:reanalyze-gene-validity')->assertSuccessful();
    expect(gdvAlerts())->toBe(1);
});

it('sees a new classification on the very next run', function () {
    trackedGene('Limited');
    Http::fake(['clingen.test/*' => Http::sequence()->push(gdvCsv(['Limited' => 'AD']))->push(gdvCsv(['Definitive' => 'AD']))]);

    $this->artisan('genomics:reanalyze-gene-validity')->assertSuccessful();
    expect(gdvAlerts())->toBe(0);
    $this->artisan('genomics:reanalyze-gene-validity')->assertSuccessful();
    expect(gdvAlerts())->toBe(1);
});

it('skips without a request when disabled or synthetic', function (array $config) {
    trackedGene('Limited');
    Http::fake();
    config($config);

    $this->artisan('genomics:reanalyze-gene-validity')->expectsOutputToContain('skipped')->assertSuccessful();
    Http::assertNothingSent();
    expect(gdvAlerts())->toBe(0);
})->with([
    'disabled' => [['services.clingen_gdv.csv_url' => '']],
    'synthetic' => [['beta.synthetic' => true]],
]);

it('finishes an interrupted run without repeating alerts already raised', function () {
    trackedGene('Limited');
    GenomicVariant::factory()->create(['gene' => 'TESTGENEX']);
    fakeGdvCsv('Definitive');

    $stop = true;
    KbChangeAlert::creating(function () use (&$stop) {
        if ($stop && gdvAlerts() === 1) {
            throw new RuntimeException('interrupted');
        }
    });
    expect(fn () => $this->artisan('genomics:reanalyze-gene-validity')->run())->toThrow(RuntimeException::class);
    expect(gdvAlerts())->toBe(1);

    $stop = false;
    $this->artisan('genomics:reanalyze-gene-validity')->assertSuccessful();
    expect(gdvAlerts())->toBe(2);
    expect(PatientTask::where('title', 'like', '%TESTGENEX%')->count())->toBe(2);
});

it('raises no alert when one disease is simply curated under two inheritance modes', function () {
    GenomicVariant::factory()->create(['gene' => 'TESTGENEX']);
    Http::fake(['clingen.test/*' => Http::response(gdvCsv(['Definitive' => 'AD', 'Limited' => 'AR']))]);

    $this->artisan('genomics:reanalyze-gene-validity')->assertSuccessful();
    $this->artisan('genomics:reanalyze-gene-validity')->assertSuccessful();
    expect(gdvAlerts())->toBe(0);
    expect(ClinGenGeneValidity::where('gene_symbol', 'TESTGENEX')->first()->baseline_classification)->toBe('Definitive');
});

it('reports a change that recurs after being reversed', function () {
    trackedGene('Limited');
    Http::fake(['clingen.test/*' => Http::sequence()
        ->push(gdvCsv(['Definitive' => 'AD'], '2026-01-01T00:00:00.000Z'))
        ->push(gdvCsv(['Limited' => 'AD'], '2026-02-01T00:00:00.000Z'))
        ->push(gdvCsv(['Definitive' => 'AD'], '2026-03-01T00:00:00.000Z'))]);

    foreach ([1, 2, 3] as $expected) {
        $this->artisan('genomics:reanalyze-gene-validity')->assertSuccessful();
        expect(gdvAlerts())->toBe($expected);
    }
});
