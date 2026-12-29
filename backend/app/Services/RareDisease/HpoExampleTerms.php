<?php

namespace App\Services\RareDisease;

/**
 * Example phenotypes for the synthetic beta, which makes no external requests.
 *
 * A small selection copied unaltered from one HPO release, chosen to fit the
 * demo patients. The data file states the release, source and license; HPO asks
 * products that show its terms to display an acknowledgement and the version.
 */
class HpoExampleTerms
{
    public static function version(): string
    {
        return self::catalog()['version'];
    }

    /**
     * Terms whose ID, label or synonym contains the query, closest first.
     *
     * @return array{version:string,terms:list<array{id:string,label:string,definition:?string,synonyms:list<string>}>}
     */
    public static function search(string $query, int $limit): array
    {
        $query = mb_strtolower($query);

        return collect(self::catalog()['terms'])
            ->map(fn (array $term): array => ['term' => $term, 'rank' => self::rank($term, $query)])
            ->whereNotNull('rank')
            ->sortBy([['rank', 'asc'], ['term.label', 'asc']])
            ->take($limit)
            ->pluck('term')
            ->values()
            ->all();
    }

    /** Lower is closer; null is no match. */
    private static function rank(array $term, string $query): ?int
    {
        $label = mb_strtolower($term['label']);
        $id = mb_strtolower($term['id']);
        $synonyms = array_map(mb_strtolower(...), $term['synonyms']);

        return match (true) {
            $query === $label, $query === $id => 0,
            in_array($query, $synonyms, true) => 1,
            str_starts_with($label, $query) => 2,
            str_contains($label, $query), str_contains($id, $query) => 3,
            str_contains(implode("\n", $synonyms), $query) => 4,
            default => null,
        };
    }

    /** @return array{version:string,terms:list<array{id:string,label:string,definition:?string,synonyms:list<string>}>} */
    private static function catalog(): array
    {
        $json = file_get_contents(resource_path('data/hpo-example-terms.json'));

        return json_decode((string) $json, true, flags: JSON_THROW_ON_ERROR);
    }
}
