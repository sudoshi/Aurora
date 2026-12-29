<?php

use App\Models\DiagnosticOdyssey;
use App\Models\User;
use App\Services\RareDisease\PhenopacketExporter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

uses(RefreshDatabase::class);

beforeEach(function () {
    Cache::flush();
    Http::preventStrayRequests();
    $this->actingAs(User::factory()->create(), 'sanctum');
    $this->search = fn (string $q, array $more = []) => $this->getJson('/api/hpo/search?'.http_build_query(['q' => $q] + $more));
});

describe('synthetic beta', function () {
    beforeEach(fn () => config(['beta.synthetic' => true]));

    it('finds example terms by name or ID without a request', function (string $query, ?string $first) {
        Http::fake();

        $response = ($this->search)($query)->assertOk()->assertJsonPath('success', true);

        expect($response->json('data.0.id'))->toBe($first);
        Http::assertNothingSent();
    })->with([
        ['Seizure', 'HP:0001250'],
        ['  seiz ', 'HP:0001250'],
        ['SEIZURES', 'HP:0001250'],
        ['HP:0001250', 'HP:0001250'],
        ['hp:0001251', 'HP:0001251'],
        ['0001251', 'HP:0001251'],
        ['atax', 'HP:0001251'],
        // Known to users by a synonym
        ['facial angiofibromas', 'HP:0009720'],
        ['interstitial lung disease', 'HP:0006530'],
        ['no such term', null],
        ['%', null],
        ['.*', null],
    ]);

    it('ranks a matching name above a matching synonym', function () {
        $labels = array_column(($this->search)('fever')->json('data'), 'label');

        expect($labels[0])->toBe('Fever')->and($labels)->toContain('Recurrent fever');
    });

    it('covers the demo with well-formed, unique terms from a stated release', function () {
        $file = json_decode(file_get_contents(resource_path('data/hpo-example-terms.json')), true, flags: JSON_THROW_ON_ERROR);
        $ids = array_column($file['terms'], 'id');

        expect($file['version'])->toMatch('#^hp/releases/\d{4}-\d{2}-\d{2}$#')
            ->and($file['license'])->not->toBeEmpty()
            ->and(count($ids))->toBeGreaterThan(100)
            ->and(array_unique($ids))->toHaveCount(count($ids));

        foreach ($file['terms'] as $term) {
            expect($term['id'])->toMatch('/^HP:\d{7}$/')
                ->and($term['label'])->toBeString()->not->toBeEmpty()
                ->and(array_keys($term))->toBe(['id', 'label', 'definition', 'synonyms'])
                ->and($term['synonyms'])->each->toBeString();
        }
    });

    it('returns the same fields as the connected search', function () {
        $response = ($this->search)('Seizure')->assertJsonPath('message', 'Success')->assertJsonPath('data.0.label', 'Seizure');

        expect(array_keys($response->json()))->toBe(['success', 'message', 'data'])
            ->and(array_keys($response->json('data.0')))->toBe(['id', 'label', 'definition', 'synonyms']);
    });

    it('respects the limit', function () {
        ($this->search)('HP:')->assertOk()->assertJsonCount(10, 'data');
        ($this->search)('HP:', ['limit' => 1])->assertOk()->assertJsonCount(1, 'data');
        ($this->search)('HP:', ['limit' => 26])->assertUnprocessable();
    });

    it('does not reuse results cached while connected', function () {
        config(['beta.synthetic' => false]);
        Http::fake(['ontology.jax.org/*' => Http::response(['terms' => [['id' => 'HP:0000001', 'name' => 'Upstream only']]])]);
        ($this->search)('upstream')->assertJsonCount(1, 'data');

        config(['beta.synthetic' => true]);
        ($this->search)('upstream')->assertOk()->assertJsonCount(0, 'data');
    });
});

describe('connected', function () {
    beforeEach(fn () => config(['beta.synthetic' => false]));

    it('reports an outage as 503 and recovers with the next search', function (Closure $outage) {
        Log::spy();
        $up = false;
        Http::fake(function () use (&$up, $outage) {
            return $up ? Http::response(['terms' => [['id' => 'HP:0001250', 'name' => 'Seizure']]]) : $outage();
        });

        ($this->search)('private words')
            ->assertStatus(503)
            ->assertJsonPath('success', false)
            ->assertJsonPath('message', 'HPO search is unavailable. Try again later.')
            ->assertJsonMissingPath('data');
        Log::shouldHaveReceived('warning')->once()->withArgs(fn (string $line) => ! str_contains($line, 'private'));

        $up = true;
        ($this->search)('private words')->assertOk()->assertJsonPath('data.0.id', 'HP:0001250');
    })->with([
        'server error' => [fn () => fn () => Http::response('down', 500)],
        'rate limited' => [fn () => fn () => Http::response([], 429)],
        'no connection' => [fn () => fn () => throw new ConnectionException('synthetic outage')],
        'not JSON' => [fn () => fn () => Http::response('<html>maintenance</html>')],
        'no term list' => [fn () => fn () => Http::response(['error' => 'moved'])],
    ]);

    it('returns no matches as an empty success', function () {
        Http::fake(['ontology.jax.org/*' => Http::response(['terms' => []])]);

        ($this->search)('nothing')->assertOk()->assertExactJson(['success' => true, 'message' => 'Success', 'data' => []]);
    });

    it('ignores an empty result an earlier version cached during an outage', function () {
        Cache::put('hpo:search:'.md5('seizure:10'), [], 3600);
        Http::fake(['ontology.jax.org/*' => Http::response(['terms' => [['id' => 'HP:0001250', 'name' => 'Seizure']]])]);

        ($this->search)('Seizure')->assertJsonPath('data.0.label', 'Seizure');
    });

    it('drops malformed terms and never exceeds the limit', function () {
        $term = fn (int $n) => ['id' => sprintf('HP:%07d', $n), 'name' => "Term $n", 'definition' => ['x'], 'synonyms' => ['a', 1, null]];
        Http::fake(['ontology.jax.org/*' => Http::response(['terms' => [
            'text', ['name' => 'No ID'], ['id' => 5, 'name' => 'Bad ID'], ['id' => "HP:0000009\n", 'name' => 'Newline'],
            ['id' => 'HP:0000008'], $term(1), $term(2), $term(3),
        ]])]);

        $data = ($this->search)('term', ['limit' => 2])->assertOk()->json('data');

        expect(array_column($data, 'label'))->toBe(['Term 1', 'Term 2'])
            ->and($data[0]['definition'])->toBeNull()
            ->and($data[0]['synonyms'])->toBe(['a']);
    });
});

it('reports the source release in the synthetic Phenopacket export', function () {
    config(['beta.synthetic' => true]);
    $odyssey = new DiagnosticOdyssey;
    $odyssey->setRelation('phenotypeFeatures', collect());
    $packet = app(PhenopacketExporter::class)->export($odyssey);
    expect($packet['metaData']['resources'][0]['version'])->toBe('hp/releases/2026-12-09');
    Http::assertNothingSent();
});
