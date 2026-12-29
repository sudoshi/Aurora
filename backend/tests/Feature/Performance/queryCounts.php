<?php

use Illuminate\Support\Facades\DB;

/**
 * Runs the request after a warm-up call, so one-off lookups (roles, caches) are
 * not counted, and returns every SQL statement it issued.
 *
 * @return list<string>
 */
function queriesFor(Closure $request): array
{
    $request();
    DB::flushQueryLog();
    DB::enableQueryLog();
    $request();
    $queries = array_column(DB::getQueryLog(), 'query');
    DB::disableQueryLog();

    return $queries;
}

/**
 * An endpoint must issue the same number of queries however many rows it
 * returns. Comparing two sizes catches N+1 loops without pinning a brittle total.
 */
function expectConstantQueries(Closure $request, Closure $addRows): void
{
    $before = queriesFor($request);
    $addRows();
    $after = queriesFor($request);

    $grown = array_filter(
        array_count_values($after),
        fn (int $count, string $sql): bool => $count > (array_count_values($before)[$sql] ?? 0),
        ARRAY_FILTER_USE_BOTH,
    );

    expect(count($after))->toBeLessThanOrEqual(
        count($before),
        'Queries grew from '.count($before).' to '.count($after).":\n".print_r($grown, true),
    );
}
