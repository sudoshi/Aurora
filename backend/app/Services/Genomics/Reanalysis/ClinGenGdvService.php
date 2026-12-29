<?php

namespace App\Services\Genomics\Reanalysis;

use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Downloads the public ClinGen Gene-Disease Validity (GDV) curations CSV.
 *
 * Every call downloads a fresh copy. A failure throws, so it can never be mistaken
 * for "ClinGen has no curations" and end as a successful run without alerts.
 */
class ClinGenGdvService
{
    /** Column positions this parser relies on; the file must still have them. */
    private const COLUMNS = [
        0 => 'GENE SYMBOL',
        1 => 'GENE ID (HGNC)',
        2 => 'DISEASE LABEL',
        3 => 'DISEASE ID (MONDO)',
        4 => 'MOI',
        6 => 'CLASSIFICATION',
        7 => 'ONLINE REPORT',
        8 => 'CLASSIFICATION DATE',
    ];

    /** Why no download may be attempted, or null when it may. */
    public function unavailableReason(): ?string
    {
        if (config('beta.synthetic')) {
            return 'this is a synthetic environment, which makes no external requests';
        }
        if (trim((string) config('services.clingen_gdv.csv_url')) === '') {
            return 'CLINGEN_GDV_CSV_URL is blank';
        }

        return null;
    }

    /**
     * @return list<array{gene_symbol:string, gene_hgnc:string, disease_label:string, disease_id:string, moi:string, classification:string, report_url:string, classification_date:string}>
     *
     * @throws GeneValidityRefreshException when current curations could not be obtained
     */
    public function refresh(): array
    {
        if (($reason = $this->unavailableReason()) !== null) {
            throw new GeneValidityRefreshException("ClinGen download not attempted: {$reason}.");
        }

        try {
            $response = Http::timeout(60)->get((string) config('services.clingen_gdv.csv_url'));
        } catch (Throwable $e) {
            throw new GeneValidityRefreshException('ClinGen could not be reached.', previous: $e);
        }

        if (! $response->successful()) {
            throw new GeneValidityRefreshException("ClinGen returned HTTP {$response->status()}.");
        }

        return $this->parse($response->body());
    }

    /** @return list<array<string, string>> */
    private function parse(string $csv): array
    {
        $rows = [];
        $hasHeader = false;

        foreach (explode("\n", $csv) as $line) {
            $cols = array_map(
                fn (?string $value): string => trim((string) $value),
                str_getcsv(trim($line), escape: ''),
            );

            if (array_intersect_key($cols, self::COLUMNS) === self::COLUMNS) {
                $hasHeader = true;

                continue;
            }

            // Only data rows have an HGNC id here; titles and ++++ separators do not.
            if (! preg_match('/^HGNC:\d+$/', $cols[1] ?? '')) {
                continue;
            }

            if ($cols[0] === '' || ($cols[2] ?? '') === '' || ($cols[6] ?? '') === '') {
                throw new GeneValidityRefreshException('The ClinGen file has an incomplete row.');
            }

            $rows[] = [
                'gene_symbol' => $cols[0],
                'gene_hgnc' => $cols[1],
                'disease_label' => $cols[2],
                'disease_id' => $cols[3],
                'moi' => $cols[4],
                'classification' => $cols[6],
                'report_url' => $cols[7] ?? '',
                'classification_date' => $cols[8] ?? '',
            ];
        }

        if (! $hasHeader || $rows === []) {
            throw new GeneValidityRefreshException('The ClinGen file does not have the expected columns and rows.');
        }

        return $rows;
    }
}
