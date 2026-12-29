<?php

use Knuckles\Scribe\Extracting\Strategies\Responses\ResponseCalls;
use Symfony\Component\Process\Process;
use Symfony\Component\Yaml\Yaml;
use Tests\openapi\AuroraSpecGenerator;
use Tests\openapi\CoreSchemas;
use Tests\openapi\RouteAuth;
use Tests\TestCase;

// Run with: vendor/bin/pest tests/openapi
// Uses no database, so it deliberately skips the Feature suite's truncation trait.
uses(TestCase::class);

function openApiSpec(): array
{
    static $spec = null;

    return $spec ??= Yaml::parseFile(base_path('public/docs/openapi.yaml'));
}

/** @return array<string, array> operations keyed like RouteAuth::apiRoutes() */
function openApiOperations(): array
{
    $operations = [];
    foreach (openApiSpec()['paths'] as $path => $item) {
        foreach (array_diff_key($item, ['parameters' => true]) as $method => $operation) {
            $operations[RouteAuth::key($method, $path)] = $operation + [
                'path' => $path, 'pathParameters' => $item['parameters'] ?? [],
            ];
        }
    }

    return $operations;
}

it('documents every API route and nothing else', function () {
    $routes = array_keys(RouteAuth::apiRoutes());
    $documented = array_keys(openApiOperations());

    expect(array_values(array_diff($routes, $documented)))->toBe([], 'Routes missing from the spec')
        ->and(array_values(array_diff($documented, $routes)))->toBe([], 'Documented routes that do not exist')
        ->and($routes)->not->toBeEmpty();
});

it('describes the event export as a CSV download', function () {
    $responses = openApiOperations()[RouteAuth::key('GET', 'api/patients/{patient}/events.csv')]['responses'];
    expect($responses[200]['content']['text/csv']['schema'])->toMatchArray([
        'type' => 'string', 'format' => 'binary',
    ]);
});

it('states the security each route enforces', function () {
    $operations = openApiOperations();
    $wrong = [];
    foreach (RouteAuth::apiRoutes() as $key => $route) {
        $documented = $operations[$key]['security'] ?? openApiSpec()['security'];
        if ($documented != RouteAuth::security($key, $route)) {
            $wrong[] = $key;
        }
    }

    expect($wrong)->toBe([]);
});

it('only leaves known routes public', function () {
    $public = array_keys(array_filter(openApiOperations(), fn (array $operation) => $operation['security'] === []));
    sort($public);

    // A new entry here means a route is reachable without credentials. Confirm that is intended.
    expect($public)->toBe([
        'GET api/auth/oidc/callback',
        'GET api/auth/oidc/redirect',
        'GET api/auth/providers',
        'GET api/beacon',
        'GET api/beacon/configuration',
        'GET api/beacon/entry_types',
        'GET api/beacon/filtering_terms',
        'GET api/beacon/g_variants',
        'GET api/beacon/info',
        'GET api/beacon/map',
        'GET api/beacon/service-info',
        'GET api/health',
        'GET api/health/ready',
        'POST api/auth/login',
        'POST api/auth/oidc/exchange',
        'POST api/auth/register',
    ]);
});

it('is structurally valid', function () {
    $schemes = array_keys(openApiSpec()['components']['securitySchemes']);
    $ids = [];
    foreach (openApiOperations() as $key => $operation) {
        $ids[] = $operation['operationId'];
        expect($operation['responses'])->not->toBeEmpty("{$key} has no responses");
        foreach ($operation['responses'] as $status => $response) {
            expect($response)->toHaveKey('description', message: "{$key} {$status}");
        }
        foreach ($operation['security'] as $requirement) {
            expect(array_diff(array_keys($requirement), $schemes))->toBe([], $key);
        }

        preg_match_all('/\{([^}]+)\}/', $operation['path'], $placeholders);
        $declared = array_column(array_filter(
            [...$operation['pathParameters'], ...($operation['parameters'] ?? [])],
            fn (array $parameter) => $parameter['in'] === 'path',
        ), 'name');
        expect($declared)->toEqualCanonicalizing($placeholders[1], $key);
    }

    expect(array_keys(array_filter(array_count_values($ids), fn (int $count) => $count > 1)))->toBe([]);
});

it('describes a success response for every operation', function () {
    $missing = [];
    foreach (openApiOperations() as $key => $operation) {
        $success = preg_grep('/^[23]/', array_map(strval(...), array_keys($operation['responses'])));
        if ($success === []) {
            $missing[] = $key;
        }
    }
    sort($missing);

    expect($missing)->toBe([
        'GET api/ai/{}', // Passes the AI service's own status through.
        'POST api/ai/{}',
        'POST api/imaging/studies/auto-link', // Always answers with an error.
    ]);
});

it('reads the metrics response type independently from request headers', function () {
    $operations = openApiOperations();
    expect(array_keys($operations['GET api/metrics']['responses'][200]['content']))->toBe(['text/plain']);
});

it('uses the typed core schemas', function () {
    $operations = openApiOperations();
    foreach (CoreSchemas::successBodies() as $key => $schema) {
        $success = array_filter(
            $operations[$key]['responses'] ?? [],
            fn (int|string $status) => str_starts_with((string) $status, '2'),
            ARRAY_FILTER_USE_KEY,
        );
        expect($success)->toHaveCount(1, $key)
            ->and(reset($success)['content']['application/json']['schema'])
            ->toEqual(json_decode(json_encode($schema), true), $key);
    }

    $references = [];
    $spec = openApiSpec();
    array_walk_recursive($spec, function (mixed $value, int|string $key) use (&$references) {
        if ($key === '$ref') {
            $references[] = substr($value, strlen('#/components/schemas/'));
        }
    });
    expect(array_values(array_diff($references, array_keys(openApiSpec()['components']['schemas']))))->toBe([]);
});

it('documents a request body wherever a controller reads one', function () {
    $operations = openApiOperations();
    $undocumented = [];
    foreach (RouteAuth::apiRoutes() as $key => $route) {
        if (str_starts_with($key, 'GET ') || isset($operations[$key]['requestBody'])) {
            continue;
        }
        $method = new ReflectionMethod($route->getControllerClass(), $route->getActionMethod());
        $lines = array_slice(
            file($method->getFileName()), $method->getStartLine() - 1, $method->getEndLine() - $method->getStartLine() + 1,
        );
        if (preg_match('/\$request->(input|all|validated?|json|string|integer|boolean|file|only|has|filled)\(/', implode($lines))) {
            $undocumented[] = $key;
        }
    }

    expect($undocumented)->toBe([]);
});

it('has no examples that look like credentials or personal details', function () {
    $found = [];
    $walk = function (array $node, string $path) use (&$walk, &$found): void {
        foreach ($node as $name => $value) {
            if (! is_array($value)) {
                continue;
            }
            if (isset($value['example']) && preg_match(AuroraSpecGenerator::PERSONAL, (string) $name)) {
                $found[] = "{$path}.{$name}";
            }
            $walk($value, "{$path}.{$name}");
        }
    };
    $walk(openApiSpec(), '');

    expect($found)->toBe([]);
});

it('never calls endpoints while generating', function () {
    $strategies = array_map(
        fn (array|string $strategy) => is_array($strategy) ? $strategy[0] : $strategy,
        config('scribe.strategies.responses'),
    );

    expect($strategies)->not->toContain(ResponseCalls::class)
        ->and(config('scribe.examples.models_source'))->toBe(['factoryMake']);
});

it('matches a fresh generation from the current source', function () {
    $process = new Process([PHP_BINARY, 'tests/openapi/generate.php', '--check'], base_path(), timeout: 120);
    $process->run();

    expect($process->getExitCode())->toBe(0, $process->getOutput().$process->getErrorOutput())
        ->and($process->getOutput())->toContain('is current');
});
