<?php

namespace Tests\openapi;

use Illuminate\Routing\Route;
use Illuminate\Support\Str;
use Knuckles\Camel\Output\OutputEndpointData;
use Knuckles\Scribe\Writing\OpenApiSpecGenerators\OpenApiGenerator;

/** Adds what Scribe cannot infer: real security, error responses and unique operation IDs. */
final class AuroraSpecGenerator extends OpenApiGenerator
{
    /** Fields whose generated example would look like a credential or a real person's details. */
    public const PERSONAL = '/password|secret|token|api_key|^mrn$|email|phone|_name$|^name$|date_of_birth/';

    /** @var array<string, Route>|null */
    private ?array $routes = null;

    /** @var array<string, array<string, array<string, mixed>>> PATCH operations by path */
    private array $patches = [];

    /** @var array<string, true> */
    private array $tags = [];

    public function root(array $root, array $groupedEndpoints): array
    {
        $root['components']['securitySchemes'] += [
            'mmePeer' => [
                'type' => 'apiKey', 'in' => 'header', 'name' => 'X-Auth-Token',
                'description' => 'Token issued to a registered Matchmaker Exchange peer.',
            ],
            'imagingViewer' => [
                'type' => 'apiKey', 'in' => 'cookie', 'name' => 'aurora_imaging',
                'description' => 'Short-lived cookie from POST /api/imaging/viewer-session.',
            ],
            'metricsToken' => [
                'type' => 'http', 'scheme' => 'bearer',
                'description' => 'Static scrape token. Required only when METRICS_TOKEN is configured.',
            ],
        ];
        $root['components']['schemas'] = CoreSchemas::components();
        $root['components']['schemas']['Error'] = [
            'type' => 'object',
            'properties' => [
                'success' => ['type' => 'boolean', 'example' => false],
                'message' => ['type' => 'string'],
                'errors' => ['nullable' => true, 'description' => 'Messages keyed by field, other details, or null.'],
            ],
        ];

        // Paths are built before the root, so both lists are complete here.
        ksort($this->tags);
        $root['tags'] = array_map(fn (string $name): array => ['name' => $name], array_keys($this->tags));
        $root['paths'] = $this->patches;

        return $root;
    }

    public function pathItem(array $pathItem, array $groupedEndpoints, OutputEndpointData $endpoint): array
    {
        $method = $endpoint->httpMethods[0];
        $key = RouteAuth::key($method, $endpoint->uri);
        $this->routes ??= RouteAuth::apiRoutes();
        $route = $this->routes[$key];

        $tag = ucfirst(explode('/', substr($route->uri(), strlen('api/')))[0]);
        $this->tags[$tag] = true;
        $pathItem['tags'] = [$tag];
        $pathItem['summary'] = $pathItem['summary'] ?: $this->summary($route);
        $pathItem['operationId'] = $this->operationId($method, $route);
        $pathItem['security'] = RouteAuth::security($key, $route);

        $restrictions = RouteAuth::restrictions($route);
        if ($restrictions !== []) {
            $pathItem['description'] = trim(
                ($pathItem['description'] ?? '')."\n\nRequires ".implode('; ', $restrictions).'.'
            );
        }

        $body = CoreSchemas::requestBodies()[$key] ?? null;
        if ($body !== null) {
            $pathItem['requestBody'] = $body;
        }

        $responses = ResponseReader::read($route);
        $typed = CoreSchemas::successBodies()[$key] ?? null;
        foreach ($typed === null ? [] : preg_grep('/^2/', array_keys($responses)) as $status) {
            $responses[$status]['content'] = ['application/json' => ['schema' => $typed]];
        }
        if ($pathItem['security'] !== [] && $pathItem['security'][0] !== []) {
            $responses[401] ??= $this->error('Missing or invalid credentials.');
        }
        if ($restrictions !== []) {
            $responses[403] ??= $this->error('The user lacks the required role or permission.');
        }
        if (RouteAuth::isThrottled($route)) {
            $responses[429] ??= $this->error('Too many requests.');
        }
        ksort($responses);
        $responses['default'] = $key === 'POST api/ai/{}' || $key === 'GET api/ai/{}'
            ? ['description' => 'Status and body passed through from the AI service.']
            : $this->error('Any other error.');
        $pathItem['responses'] = $responses;
        $pathItem = $this->withStableExamples($pathItem);

        // Scribe documents only the first method of a PUT|PATCH route.
        if ($method === 'PUT' && in_array('PATCH', $route->methods(), true)) {
            $this->patches['/'.$endpoint->uri]['patch'] = [
                ...$pathItem, 'operationId' => $this->operationId('PATCH', $route),
            ];
        }

        return $pathItem;
    }

    /**
     * Scribe picks enum and boolean examples with an unseedable random source.
     *
     * @param  array<array-key, mixed>  $node
     * @return array<array-key, mixed>
     */
    private function withStableExamples(array $node): array
    {
        $node = array_map(fn (mixed $value) => is_array($value) ? $this->withStableExamples($value) : $value, $node);
        foreach (preg_grep(self::PERSONAL, array_keys($node)) as $name) {
            if (is_array($node[$name])) {
                unset($node[$name]['example']);
            }
        }
        if (! array_key_exists('example', $node)) {
            return $node;
        }
        $type = $node['type'] ?? $node['schema']['type'] ?? null;
        $enum = $node['enum'] ?? $node['schema']['enum'] ?? [];

        return match (true) {
            $enum !== [] => ['example' => array_values($enum)[0]] + $node,
            $type === 'boolean' => ['example' => true] + $node,
            $type === 'array' && isset($node['items']['enum']) => ['example' => [array_values($node['items']['enum'])[0]]] + $node,
            $type === 'array' && isset($node['items']['example']) => ['example' => [$node['items']['example']]] + $node,
            $type === 'array' && isset($node['items']['properties']) => ['example' => [
                array_map(fn (array $property) => $property['example'] ?? null, $node['items']['properties']),
            ]] + $node,
            default => $node,
        };
    }

    /** Fallback for controller methods without a docblock, e.g. "Case: add team member". */
    private function summary(Route $route): string
    {
        $controller = Str::headline(Str::beforeLast(class_basename((string) $route->getControllerClass()), 'Controller'));
        $action = $route->getActionMethod();

        return $controller.($action === '__invoke' ? '' : ': '.Str::lower(Str::headline($action)));
    }

    /** Built from the route, because summaries repeat and change with wording. */
    private function operationId(string $method, Route $route): string
    {
        $path = preg_replace('/[^A-Za-z0-9]+/', ' ', substr($route->uri(), strlen('api/')));

        return strtolower($method).str_replace(' ', '', ucwords((string) $path));
    }

    /** @return array<string, mixed> */
    private function error(string $description): array
    {
        return [
            'description' => $description,
            'content' => ['application/json' => ['schema' => ['$ref' => '#/components/schemas/Error']]],
        ];
    }
}
