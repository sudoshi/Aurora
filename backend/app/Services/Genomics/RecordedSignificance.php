<?php

namespace App\Services\Genomics;

use App\Models\Clinical\GenomicVariant;
use Illuminate\Support\Facades\DB;

/**
 * Group explicit stored labels only. A group does not imply actionability,
 * currency of the source annotation or absence of a disease.
 */
final class RecordedSignificance
{
    public const LIMIT = 100;

    public const NORMALIZED = "lower(regexp_replace(btrim(coalesce(clinical_significance, '')), '[[:space:]_]+', '_', 'g'))";

    /** Disease-causing labels: the germline terms, and the somatic terms for the same finding in a tumor. */
    public const PATHOGENIC = ['pathogenic', 'likely_pathogenic', 'pathogenic/likely_pathogenic', 'oncogenic', 'likely_oncogenic', 'oncogenic/likely_oncogenic'];

    private const BENIGN = ['benign', 'likely_benign', 'benign/likely_benign'];

    private const GROUP = 'CASE
        WHEN '.self::NORMALIZED." IN ('pathogenic','likely_pathogenic','pathogenic/likely_pathogenic','oncogenic','likely_oncogenic','oncogenic/likely_oncogenic') THEN 'pathogenic'
        WHEN ".self::NORMALIZED." IN ('vus','uncertain_significance') THEN 'uncertain'
        WHEN ".self::NORMALIZED." = '' THEN 'unclassified'
        ELSE 'other' END";

    public static function totals(): array
    {
        return GenomicVariant::query()->selectRaw(self::GROUP.' AS bucket, count(*) AS total')
            ->groupBy('bucket')->pluck('total', 'bucket')->all();
    }

    public static function isPathogenic(?string $label): bool
    {
        return in_array(self::normalize($label), self::PATHOGENIC, true);
    }

    public static function isBenign(?string $label): bool
    {
        return in_array(self::normalize($label), self::BENIGN, true);
    }

    public static function isUncertain(?string $label): bool
    {
        return in_array(self::normalize($label), ['vus', 'uncertain_significance'], true);
    }

    private static function normalize(?string $label): string
    {
        return strtolower((string) preg_replace('/[\s_]+/', '_', trim((string) $label)));
    }

    public static function applyFilter($query, string $text): void
    {
        $label = strtolower((string) preg_replace('/[\s_]+/', '_', trim($text)));
        $query->whereIn(DB::raw(self::NORMALIZED), match ($label) {
            'uncertain_significance', 'vus' => ['uncertain_significance', 'vus'],
            default => [$label],
        });
    }

    public static function forPatient(int $patient, callable $format): array
    {
        // Use one PostgreSQL statement so concurrent uploads cannot put the
        // counts and samples out of sync. Rank IDs before reading full rows.
        $bucketed = DB::table('clinical.genomic_variants')->where('patient_id', $patient)
            ->selectRaw('id, '.self::GROUP.' AS bucket');
        $ranked = DB::query()->fromSub($bucketed, 'b')
            ->selectRaw('id, bucket, count(*) over (partition by bucket) AS total,
                row_number() over (partition by bucket order by id desc) AS ordinal');

        $rows = GenomicVariant::query()->from('clinical.genomic_variants as v')
            ->joinSub($ranked, 'r', 'v.id', '=', 'r.id')
            ->whereRaw("r.ordinal <= CASE WHEN r.bucket IN ('pathogenic', 'uncertain') THEN ? ELSE 1 END", [self::LIMIT])
            ->select(['v.*', 'r.bucket', 'r.total'])->orderByDesc('v.id')->get();

        $totals = ['pathogenic' => 0, 'uncertain' => 0, 'unclassified' => 0, 'other' => 0];
        $lists = ['pathogenic' => [], 'uncertain' => []];
        foreach ($rows as $row) {
            $totals[$row->bucket] = (int) $row->total;
            if (isset($lists[$row->bucket])) {
                $lists[$row->bucket][] = $format($row);
            }
        }

        return [
            'total_variant_count' => array_sum($totals),
            'pathogenic_count' => $totals['pathogenic'],
            'uncertain_count' => $totals['uncertain'],
            'unclassified_count' => $totals['unclassified'],
            'other_count' => $totals['other'],
            'pathogenic_truncated' => $totals['pathogenic'] > self::LIMIT,
            'uncertain_truncated' => $totals['uncertain'] > self::LIMIT,
            ...$lists,
        ];
    }
}
