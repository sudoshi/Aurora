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
 * The files are read in small pieces into a temporary table, then compared with the cache in
 * one transaction: readers keep seeing the previous release until everything has loaded, and
 * any fault leaves it in place. Only rows that differ are written, because a weekly release
 * repeats almost all of its 4.6 million rows. Variants missing from the new release are kept
 * but marked is_current = false, so they no longer match patients.
 */
class ClinVarSyncService
{
    private const SOURCE_URL = 'https://ftp.ncbi.nlm.nih.gov/pub/clinvar/vcf_GRCh38/clinvar.vcf.gz';

    /** The VCF names a variant only by genomic position. The transcript and protein change are in this file. */
    private const NAMES_URL = 'https://ftp.ncbi.nlm.nih.gov/pub/clinvar/tab_delimited/variant_summary.txt.gz';

    /** The build of the file at SOURCE_URL; rows labelled otherwise never match a patient variant. */
    public const BUILD = 'GRCh38';

    private const BATCH = 5000;

    private const KEYS = ['chromosome', 'position', 'reference_allele', 'alternate_allele', 'genome_build'];

    private const VALUES = [
        'variation_id', 'rs_id', 'gene_symbol', 'hgvs', 'name',
        'clinical_significance', 'disease_name', 'review_status', 'is_pathogenic',
    ];

    /** Column width, shared with patient variants. A shortened allele would be a different variant. */
    private const MAX_ALLELE_LENGTH = 500;

    public function __construct(private readonly ClinVarVcfReader $reader) {}

    /** A synthetic site makes no outside requests unless its operator has connected ClinVar. */
    public static function available(): bool
    {
        return ! config('beta.synthetic') || config('beta.clinvar_connected');
    }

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
        if (! self::available()) {
            throw new RuntimeException('ClinVar is not connected in this synthetic environment.');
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
            $names = tempnam(sys_get_temp_dir(), 'clinvar_');
            try {
                $this->download(self::SOURCE_URL, $path);
                $this->download(self::NAMES_URL, $names);

                $result = DB::transaction(function () use ($path, $names, $build, $syncLog): array {
                    $counts = $this->import($path, $names, $build, $syncLog->id);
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
                @unlink($names);
            }

            $this->refreshStatistics();

            return $result;
        } catch (\Throwable $e) {
            $syncLog->update([
                'status' => 'failed',
                'error_message' => $e->getMessage(),
                'finished_at' => now(),
            ]);
            throw $e;
        }
    }

    /**
     * Refresh planner statistics after millions of writes: without them, broad searches took
     * 5 to 12 seconds instead of about one. The import has already been committed, so a fault
     * here is reported and does not undo or fail it.
     */
    private function refreshStatistics(): void
    {
        try {
            // VACUUM cannot run inside a transaction.
            DB::statement(DB::transactionLevel() === 0
                ? 'VACUUM (ANALYZE) clinical.clinvar_variants'
                : 'ANALYZE clinical.clinvar_variants');
        } catch (\Throwable $e) {
            Log::warning('ClinVarSyncService: unable to refresh table statistics', ['error' => $e->getMessage()]);
        }
    }

    private function download(string $url, string $path): void
    {
        Log::info('ClinVarSyncService: downloading', ['url' => $url]);

        $response = Http::timeout(600)->withOptions(['sink' => $path])->get($url);

        if (! $response->successful()) {
            throw new RuntimeException("ClinVar download failed: HTTP {$response->status()}.");
        }
    }

    /**
     * @return array{inserted: int, updated: int, skipped: int, retired: int, errors: int}
     */
    private function import(string $path, string $names, string $build, int $release): array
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

        $skipped = $this->stage($path, $names, $build);
        $stored = (int) DB::scalar('select count(*) from clinvar_release');
        if ($stored === 0) {
            throw new RuntimeException('The ClinVar file contained no usable variants.');
        }

        // Everything missing from this file is about to be retired, so doubt a sudden collapse.
        $current = ClinVarVariant::current()->where('genome_build', $build)->count();
        if ($stored < $current / 2) {
            throw new RuntimeException("The ClinVar file has only {$stored} usable variants; {$current} are current.");
        }

        return [...$this->apply($build, $release), 'skipped' => $skipped, 'errors' => 0];
    }

    /** Load both files into the temporary table clinvar_release. Returns the number of rows left out. */
    private function stage(string $path, string $names, string $build): int
    {
        // Sorting and hashing millions of rows in the default 4 MB would spill to disk many times over.
        DB::statement("set local work_mem = '256MB'");
        DB::statement('drop table if exists clinvar_rows, clinvar_names, clinvar_release');
        DB::statement('create temporary table clinvar_rows (chromosome text, position bigint, reference_allele text,
            alternate_allele text, genome_build text, variation_id text, rs_id text, gene_symbol text, hgvs text,
            clinical_significance text, disease_name text, review_status text, is_pathogenic boolean) on commit drop');
        DB::statement('create temporary table clinvar_names (variation_id text, name text) on commit drop');

        $skipped = 0;
        $rows = function () use ($path, $build, &$skipped): \Generator {
            foreach ($this->reader->rows($path, $build) as $fields) {
                $row = $this->parseVcfRow($fields, $build);
                if ($row === null) {
                    $skipped++;
                } else {
                    yield $row;
                }
            }
        };
        $this->copy('clinvar_rows', $rows());
        $this->copy('clinvar_names', $this->reader->names($names, $build));

        // One row for each variant. If a file repeats one, a pathogenic call wins.
        DB::statement('create temporary table clinvar_release on commit drop as
            select distinct on (chromosome, position, reference_allele, alternate_allele) r.*, n.name
            from clinvar_rows r
            left join (select variation_id, min(name) as name from clinvar_names group by variation_id) n using (variation_id)
            order by chromosome, position, reference_allele, alternate_allele, is_pathogenic desc');
        DB::statement('analyze clinvar_release');

        return $skipped;
    }

    /**
     * Write the differences between clinvar_release and the cache.
     *
     * @return array{inserted: int, updated: int, retired: int}
     */
    private function apply(string $build, int $release): array
    {
        $same = implode(' and ', array_map(fn ($c) => "v.{$c} = r.{$c}", self::KEYS));
        $old = implode(', ', array_map(fn ($c) => "v.{$c}", self::VALUES));
        $new = implode(', ', array_map(fn ($c) => "r.{$c}", self::VALUES));
        $set = implode(', ', array_map(fn ($c) => "{$c} = r.{$c}", self::VALUES));
        $columns = implode(', ', [...self::KEYS, ...self::VALUES]);
        $now = now()->toDateTimeString();

        $retired = DB::update("update clinical.clinvar_variants v set is_current = false, updated_at = ?
            where v.is_current and v.genome_build = ? and not exists (select from clinvar_release r where {$same})", [$now, $build]);
        $updated = DB::update("update clinical.clinvar_variants v
            set {$set}, is_current = true, last_sync_id = ?, last_synced_at = ?, updated_at = ?
            from clinvar_release r where {$same} and (not v.is_current or ({$old}) is distinct from ({$new}))", [$release, $now, $now]);
        $inserted = DB::affectingStatement("insert into clinical.clinvar_variants ({$columns}, is_current, last_sync_id, last_synced_at, created_at, updated_at)
            select {$columns}, true, ?::bigint, ?::timestamp, ?::timestamp, ?::timestamp from clinvar_release r
            where not exists (select from clinical.clinvar_variants v where {$same})
            order by chromosome, position", [$release, $now, $now, $now]);

        return ['inserted' => $inserted, 'updated' => $updated, 'retired' => $retired];
    }

    /** @param iterable<int, array<int|string, string|int|bool|null>> $rows */
    private function copy(string $table, iterable $rows): void
    {
        $pdo = DB::connection()->getPdo();
        $write = method_exists($pdo, 'copyFromArray') ? $pdo->copyFromArray(...) : $pdo->pgsqlCopyFromArray(...);
        $send = function (array $lines) use ($write, $table): void {
            if (! $write($table, $lines)) {
                throw new RuntimeException('The ClinVar rows could not be stored.');
            }
        };

        $lines = [];
        foreach ($rows as $row) {
            $lines[] = implode("\t", array_map(self::copyValue(...), $row));
            if (count($lines) >= self::BATCH) {
                $send($lines);
                $lines = [];
            }
        }
        if ($lines !== []) {
            $send($lines);
        }
    }

    /** One value in PostgreSQL's COPY text format. */
    private static function copyValue(string|int|bool|null $value): string
    {
        return match (true) {
            $value === null => '\\N',
            is_bool($value) => $value ? 't' : 'f',
            default => strtr((string) $value, ['\\' => '\\\\', "\t" => '\t', "\n" => '\n', "\r" => '\r']),
        };
    }

    /**
     * @param  string[]  $fields
     * @return array<string, string|int|bool|null>|null in the column order of clinvar_rows, or null when the variant cannot be stored exactly
     */
    private function parseVcfRow(array $fields, string $build): ?array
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
            'chromosome' => substr(ltrim($chrom, 'chr'), 0, 10),
            'position' => (int) $pos,
            'reference_allele' => $ref,
            'alternate_allele' => $alt,
            'genome_build' => $build,
            'variation_id' => $vcfId !== '.' ? substr($vcfId, 0, 30) : null,
            'rs_id' => $rsId ? substr($rsId, 0, 30) : null,
            'gene_symbol' => $gene ? substr($gene, 0, 100) : null,
            'hgvs' => $hgvs ? substr($hgvs, 0, 500) : null,
            'clinical_significance' => $sig ? substr($sig, 0, 200) : null,
            'disease_name' => $disease,
            'review_status' => $revStatus ? substr($revStatus, 0, 200) : null,
            'is_pathogenic' => $this->isPathogenic($sig),
        ];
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
