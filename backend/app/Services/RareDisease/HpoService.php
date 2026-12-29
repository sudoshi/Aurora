<?php

namespace App\Services\RareDisease;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpKernel\Exception\ServiceUnavailableHttpException;

/**
 * Proxies the Human Phenotype Ontology search API (ontology.jax.org) with caching.
 * The legacy hpo.jax.org host is deprecated; the current API is ontology.jax.org/api/hp.
 * The synthetic beta searches a few example terms instead and never calls it.
 */
class HpoService
{
    private const BASE = 'https://ontology.jax.org/api/hp';

    /**
     * @return array<int, array{id:string,label:string,definition:?string,synonyms:array<int,string>}>
     *
     * @throws ServiceUnavailableHttpException when HPO cannot be searched; an empty result means no match
     */
    public function search(string $query, int $limit = 10): array
    {
        $query = trim($query);
        if ($query === '') {
            return [];
        }
        $limit = max(1, min($limit, 25));

        if (config('beta.synthetic')) {
            return HpoExampleTerms::search($query, $limit);
        }

        // v2: earlier entries may hold an outage saved as an empty result
        $cacheKey = 'hpo:search:v2:'.md5(mb_strtolower($query).':'.$limit);

        return Cache::remember($cacheKey, now()->addHours(24), fn (): array => $this->fetch($query, $limit));
    }

    /**
     * @return array<int, array{id:string,label:string,definition:?string,synonyms:array<int,string>}>
     */
    private function fetch(string $query, int $limit): array
    {
        try {
            $response = Http::timeout(10)->acceptJson()->get(self::BASE.'/search', [
                'q' => $query,
                'limit' => $limit,
            ]);
        } catch (ConnectionException) {
            throw $this->unavailable('no connection');
        }

        $terms = $response->successful() ? $response->json('terms') : null;
        if (! is_array($terms)) {
            throw $this->unavailable('status '.$response->status());
        }

        return collect($terms)
            ->filter(fn (mixed $t): bool => is_array($t)
                && is_string($t['id'] ?? null) && preg_match('/^HP:\d{7}$/D', $t['id'])
                && is_string($t['name'] ?? null) && $t['name'] !== '')
            ->map(fn (array $t): array => [
                'id' => $t['id'],
                'label' => $t['name'],
                'definition' => is_string($t['definition'] ?? null) ? $t['definition'] : null,
                'synonyms' => array_values(array_filter((array) ($t['synonyms'] ?? []), is_string(...))),
            ])
            ->take($limit)
            ->values()
            ->all();
    }

    /** The search text may describe a patient, so it is not logged. */
    private function unavailable(string $reason): ServiceUnavailableHttpException
    {
        Log::warning("HPO search unavailable: {$reason}");

        return new ServiceUnavailableHttpException(message: 'HPO search is unavailable. Try again later.');
    }
}
