<?php

namespace Tests\openapi;

use App\Http\Middleware\AuthenticateMmePeer;
use Illuminate\Auth\Middleware\Authenticate;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Route as Router;

/** Reads what a route really requires, so the spec cannot drift from the middleware. */
final class RouteAuth
{
    /** Routes whose controller checks credentials itself, which middleware cannot show. */
    private const CONTROLLER_SCHEMES = [
        'GET api/imaging/viewer-authorization/{}' => [['imagingViewer' => []]],
        // The token is only required when METRICS_TOKEN is set.
        'GET api/metrics' => [[], ['metricsToken' => []]],
    ];

    /** @return array<string, Route> keyed by "METHOD uri", with parameter names removed */
    public static function apiRoutes(): array
    {
        $routes = [];
        foreach (Router::getRoutes()->getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/')) {
                continue;
            }
            foreach (array_diff($route->methods(), ['HEAD']) as $method) {
                $routes[self::key($method, $route->uri())] = $route;
            }
        }

        return $routes;
    }

    /** Scribe renames parameters ({patient} to {patient_id}), so names are ignored. */
    public static function key(string $method, string $uri): string
    {
        return strtoupper($method).' '.preg_replace('/\{[^}]+\}/', '{}', ltrim($uri, '/'));
    }

    public static function usesSanctum(Route $route): bool
    {
        return in_array(Authenticate::class.':sanctum', self::middleware($route), true);
    }

    /**
     * OpenAPI security requirement for an operation.
     *
     * @return list<array<string, list<string>>>
     */
    public static function security(string $key, Route $route): array
    {
        return match (true) {
            self::usesSanctum($route) => [['default' => []]],
            in_array(AuthenticateMmePeer::class, self::middleware($route), true) => [['mmePeer' => []]],
            default => self::CONTROLLER_SCHEMES[$key] ?? [],
        };
    }

    /** @return list<string> role or permission rules, e.g. "role: admin or super-admin" */
    public static function restrictions(Route $route): array
    {
        $rules = [];
        foreach (self::middleware($route) as $middleware) {
            if (preg_match('/(Role|Permission|RoleOrPermission)Middleware:([^,]+)/', $middleware, $match) === 1) {
                $rules[] = strtolower($match[1]).': '.str_replace('|', ' or ', $match[2]);
            }
        }

        return $rules;
    }

    public static function isThrottled(Route $route): bool
    {
        return preg_grep('/ThrottleRequests/', self::middleware($route)) !== [];
    }

    /** @return list<string> */
    private static function middleware(Route $route): array
    {
        return array_values(array_filter(Router::gatherRouteMiddleware($route), is_string(...)));
    }
}
