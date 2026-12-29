<?php

namespace App\Services\Genomics;

use App\Models\Clinical\ClinVarSyncLog;
use App\Models\Clinical\ClinVarVariant;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use InvalidArgumentException;
use RuntimeException;

/**
 * Replaces the local ClinVar cache with the current GRCh38 release from NCBI.
 *
 * The file is read in small pieces and stored in one transaction: readers keep seeing
 * the previous release until the whole file has loaded, and any fault leaves it in place.
 * Upserts are keyed on coordinates, alleles and build, so re-runs are safe. Variants missing
 * from the new release are kept but marked is_current = false, so they no longer match patients.
 */
class ClinVarSyncService
{
    private const SOURCE_URL = 'https://ftp.ncbi.nlm.nih.gov/pub/clinvar/vcf_GRCh38/clinvar.vcf.gz';

    /** The build of the file at SOURCE_URL; rows labelled otherwise never match a patient variant. */
    public const BUILD = 'GRCh38';

    private const BATCH = 1000;

    /** Column width, shared with patient variants. A shortened allele would be a different variant. */
    private const MAX_ALLELE_LENGTH = 500;

    public function __construct(private readonly ClinVarVcfReader $reader) {}

    /**
     * @param  bool  $papuOnly  no longer supported; kept so old callers get an explanation
     * @return array{inserted: int, updated: int, skipped: int, retired: int, errors: int, log_id: int}
     */
    public function sync(bool $papuOnly = false, string $build = self::BUILD): array
    {
        if ($papuOnly) {
            throw new InvalidArgumentException(
                'The PAPU file covers only pseudoautosomal regions, alternate loci, patches and unplaced sequences, not pathogenic variants. Request a full ClinVar sync instead.'
            );
        }
        if ($build !== self::BUILD) {
            throw new InvalidArgumentException('Only the '.self::BUILD.' ClinVar file is available.');
        }
        if (config('beta.synthetic')) {
            throw new RuntimeException('ClinVar is not downloaded in a synthetic environment.');
        }

        $syncLog = ClinVarSyncLog::create([
            'genome_build' => $build,
            'papu_only' => false,
            'source_url' => self::SOURCE_URL,
            'status' => 'running',
            'started_at' => now(),
        ]);

        try {
            $path = tempnam(sys_get_temp_dir(), 'clinvar_');
            try {
                $this->download($path);

                return DB::transaction(function () use ($path, $build, $syncLog): array {
                    $counts = $this->import($path, $build, $syncLog->id);
                    $syncLog->update([
                        'status' => 'completed',
                        'variants_inserted' => $counts['inserted'],
                        'variants_updated' => $counts['updated'],
                        'variants_skipped' => $counts['skipped'],
                        'variants_retired' => $counts['retired'],
                        'finished_at' => now(),
                    ]);

                    return array_merge($counts, ['log_id' => $syncLog->id]);
                });
            } finally {
                @unlink($path);
            }
        } catch (\Throwable $e) {
            $syncLog->update([
                'status' => 'failed',
                'error_message' => $e->getMessage(),
                'finished_at' => now(),
            ]);
            throw $e;
        }
    }

    private function download(string $path): void
    {
        Log::info('ClinVarSyncService: downloading', ['url' => self::SOURCE_URL]);

        $response = Http::timeout(600)->withOptions(['sink' => $path])->get(self::SOURCE_URL);

        if (! $response->successful()) {
            throw new RuntimeException("ClinVar download failed: HTTP {$response->status()}.");
        }
    }

    /**
     * @return array{inserted: int, updated: int, skipped: int, retired: int, errors: int}
     */
    private function import(string $path, string $build, int $release): array
    {
        // Two imports at once would block or deadlock on each other's rows.
        if (! DB::scalar("select pg_try_advisory_xact_lock(hashtext('clinvar-sync'))")) {
            throw new RuntimeException('Another ClinVar sync is already running.');
        }

        // Downloads can finish out of order. Do not replace a newer committed
        // release with the response from an earlier request.
        if (ClinVarSyncLog::where('genome_build', $build)->where('status', 'completed')
            ->where('papu_only', false)->where('id', '>', $release)->exists()) {
            throw new RuntimeException('A newer ClinVar import has already completed.');
        }

        $before = ClinVarVariant::toBase()
            ->selectRaw('count(*) as total, count(*) filter (where is_current and genome_build = ?) as current', [$build])
            ->first();
        $syncedAt = now()->toDateTimeString();
        $stored = 0;
        $skipped = 0;
        $batch = [];

        foreach ($this->reader->rows($path, $build) as $fields) {
            $row = $this->parseVcfRow($fields, $build, $syncedAt);
            if ($row === null) {
                $skipped++;

                continue;
            }
            $row['last_sync_id'] = $release;
            $batch[] = $row;
            if (count($batch) >= self::BATCH) {
                $stored += $this->flushBatch($batch);
                $batch = [];
            }
        }
        if ($batch !== []) {
            $stored += $this->flushBatch($batch);
        }
        if ($stored === 0) {
            throw new RuntimeException('The ClinVar file contained no usable variants.');
        }

        // Everything missing from this file is about to be retired, so doubt a sudden collapse.
        if ($stored < $before->current / 2) {
            throw new RuntimeException("The ClinVar file has only {$stored} usable variants; {$before->current} are current.");
        }

        $retired = ClinVarVariant::current()
            ->where('genome_build', $build)
            ->whereRaw('last_sync_id is distinct from ?', [$release])
            ->update(['is_current' => false]);
        $inserted = ClinVarVariant::count() - $before->total;

        return [
            'inserted' => $inserted, 'updated' => $stored - $inserted,
            'skipped' => $skipped, 'retired' => $retired, 'errors' => 0,
        ];
    }

    /**
     * @param  string[]  $fields
     * @return array<string, mixed>|null null when the variant cannot be stored exactly
     */
    private function parseVcfRow(array $fields, string $build, string $syncedAt): ?array
    {
        [$chrom, $pos, $vcfId, $ref, $alt] = $fields;

        if (str_contains($alt, ',') || max(strlen($ref), strlen($alt)) > self::MAX_ALLELE_LENGTH) {
            return null;
        }

        $info = $this->parseInfo($fields[7] ?? '');

        $sig = $this->normalizeSig($info['CLNSIG'] ?? null);
        $gene = $this->parseGeneInfo($info['GENEINFO'] ?? null);
        $disease = isset($info['CLNDN']) ? str_replace(['|', '_'], ['; ', ' '], $info['CLNDN']) : null;
        $revStatus = isset($info['CLNREVSTAT']) ? str_replace(['_', ','], [' ', ', '], $info['CLNREVSTAT']) : null;
        $hgvs = $info['CLNHGVS'] ?? null;
        $rsId = isset($info['RS']) ? 'rs'.$info['RS'] : null;

        return [
            'variation_id' => $vcfId !== '.' ? substr($vcfId, 0, 30) : null,
            'rs_id' => $rsId ? substr($rsId, 0, 30) : null,
            'chromosome' => substr(ltrim($chrom, 'chr'), 0, 10),
            'position' => (int) $pos,
            'reference_allele' => $ref,
            'alternate_allele' => $alt,
            'genome_build' => $build,
            'gene_symbol' => $gene ? substr($gene, 0, 100) : null,
            'hgvs' => $hgvs ? substr($hgvs, 0, 500) : null,
            'clinical_significance' => $sig ? substr($sig, 0, 200) : null,
            'disease_name' => $disease,
            'review_status' => $revStatus ? substr($revStatus, 0, 200) : null,
            'is_pathogenic' => $this->isPathogenic($sig),
            'is_current' => true,
            'last_synced_at' => $syncedAt,
            'created_at' => $syncedAt,
            'updated_at' => $syncedAt,
        ];
    }

    /** @param array<string, mixed>[] $batch @return int rows stored */
    private function flushBatch(array $batch): int
    {
        $deduped = [];
        foreach ($batch as $row) {
            $key = $row['chromosome'].':'.$row['position'].':'.$row['reference_allele'].':'.$row['alternate_allele'];
            if (! isset($deduped[$key]) || $row['is_pathogenic']) {
                $deduped[$key] = $row;
            }
        }
        $keys = ['chromosome', 'position', 'reference_allele', 'alternate_allele', 'genome_build'];
        $update = [
            'variation_id', 'rs_id', 'gene_symbol', 'hgvs',
            'clinical_significance', 'disease_name', 'review_status',
            'is_pathogenic', 'is_current', 'last_sync_id', 'last_synced_at', 'updated_at',
        ];

        ClinVarVariant::upsert(array_values($deduped), $keys, $update);

        return count($deduped);
    }

    /** @return array<string, string> */
    private function parseInfo(string $infoStr): array
    {
        $info = [];
        foreach (explode(';', $infoStr) as $part) {
            if (str_contains($part, '=')) {
                [$k, $v] = explode('=', $part, 2);
                $info[trim($k)] = trim($v);
            }
        }

        return $info;
    }

    private function parseGeneInfo(?string $geneinfo): ?string
    {
        if ($geneinfo === null || $geneinfo === '') {
            return null;
        }
        $first = explode('|', $geneinfo)[0];

        return explode(':', $first)[0];
    }

    private function normalizeSig(?string $sig): ?string
    {
        if ($sig === null || $sig === '') {
            return null;
        }
        $sig = str_replace('_', ' ', $sig);

        return explode('|', $sig)[0];
    }

    private function isPathogenic(?string $sig): bool
    {
        if ($sig === null) {
            return false;
        }
        $lower = strtolower($sig);

        return str_contains($lower, 'pathogenic') && ! str_contains($lower, 'conflicting');
    }
}
