<?php

use App\Services\Genomics\Reanalysis\ClinGenGdvService;
use App\Services\Genomics\Reanalysis\GeneValidityRefreshException;
use Illuminate\Support\Facades\Http;

// Fixture CSV: 5 preamble/separator lines + column header + separator + 2 data rows
// Mirrors the real ClinGen GDV download format exactly.
$gdvFixtureCsv = implode("\n", [
    '"CLINGEN GENE DISEASE VALIDITY CURATIONS",""',
    '"FILE CREATED: 2026-06-15",""',
    '"WEBPAGE: https://search.clinicalgenome.org/kb/gene-validity",""',
    '"+++++++++++++","+++++++++++++++"',
    '"GENE SYMBOL","GENE ID (HGNC)","DISEASE LABEL","DISEASE ID (MONDO)","MOI","SOP","CLASSIFICATION","ONLINE REPORT","CLASSIFICATION DATE","GCEP"',
    '"+++++++++++++","+++++++++++++++"',
    '"BRCA1","HGNC:1100","BRCA1-related cancer predisposition","MONDO:0700268","AD","SOP10","Definitive","https://search.clinicalgenome.org/kb/gene-validity/CGGV:assertion_123","2024-08-29T17:00:00.000Z","Hereditary Cancer Gene Curation Expert Panel"',
    '"ABCB6","HGNC:42","ABCB6-related condition","MONDO:0012345","AR","SOP10","Limited","https://search.clinicalgenome.org/kb/gene-validity/CGGV:assertion_456","2023-03-10T12:00:00.000Z","Some Expert Panel"',
]);

beforeEach(function () use ($gdvFixtureCsv) {
    config(['services.clingen_gdv.csv_url' => 'https://clingen.test/gdv.csv']);
    $this->service = new ClinGenGdvService;
    $this->fixtureCsv = $gdvFixtureCsv;
});

it('parses fixture CSV and returns both data rows via refresh', function () {
    Http::fake(['https://clingen.test/gdv.csv' => Http::response($this->fixtureCsv, 200)]);

    $rows = $this->service->refresh();

    expect($rows)->toHaveCount(2);
    expect($rows[0]['gene_symbol'])->toBe('BRCA1');
    expect($rows[0]['classification'])->toBe('Definitive');
    expect($rows[0]['disease_id'])->toBe('MONDO:0700268');
    expect($rows[1]['gene_symbol'])->toBe('ABCB6');
    expect($rows[1]['classification'])->toBe('Limited');
});

it('downloads a fresh copy on every call', function () {
    Http::fake(['https://clingen.test/gdv.csv' => Http::sequence()
        ->push($this->fixtureCsv)
        ->push(str_replace('"Limited"', '"Moderate"', $this->fixtureCsv))]);

    expect($this->service->refresh()[1]['classification'])->toBe('Limited');
    expect($this->service->refresh()[1]['classification'])->toBe('Moderate');
});

it('refuses a response it cannot trust', function (string $case, string $reason) {
    $csv = $this->fixtureCsv;
    Http::fake(['https://clingen.test/gdv.csv' => match ($case) {
        'server error' => Http::response($csv, 500),
        'no connection' => Http::failedConnection(),
        'web page' => Http::response('<html>Maintenance</html>'),
        'empty body' => Http::response(''),
        'header without rows' => Http::response(strstr($csv, '"BRCA1"', true)),
        'reordered columns' => Http::response(str_replace('"SOP","CLASSIFICATION"', '"CLASSIFICATION","SOP"', $csv)),
        'cut off mid-row' => Http::response(strstr($csv, '"Limited"', true)),
    }]);

    expect(fn () => $this->service->refresh())->toThrow(GeneValidityRefreshException::class, $reason);
})->with([
    ['server error', 'HTTP 500'],
    ['no connection', 'could not be reached'],
    ['web page', 'expected columns and rows'],
    ['empty body', 'expected columns and rows'],
    ['header without rows', 'expected columns and rows'],
    ['reordered columns', 'expected columns and rows'],
    ['cut off mid-row', 'incomplete row'],
]);

it('makes no request when unconfigured or synthetic', function (array $config) {
    Http::fake();
    config($config);

    expect($this->service->unavailableReason())->not->toBeNull();
    expect(fn () => $this->service->refresh())->toThrow(GeneValidityRefreshException::class);
    Http::assertNothingSent();
})->with([
    'blank address' => [['services.clingen_gdv.csv_url' => '']],
    'synthetic beta' => [['beta.synthetic' => true]],
]);

it('skips preamble and header lines (no HGNC ids in those rows)', function () {
    Http::fake(['https://clingen.test/gdv.csv' => Http::response($this->fixtureCsv, 200)]);

    $rows = $this->service->refresh();

    // Only the 2 real data rows should come through; preamble lines have no HGNC:\d+
    foreach ($rows as $row) {
        expect($row['gene_hgnc'])->toMatch('/^HGNC:\d+/');
    }
});
