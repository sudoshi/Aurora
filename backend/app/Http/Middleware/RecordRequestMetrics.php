<?php

namespace App\Http\Middleware;

use App\Services\RequestMetrics;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RecordRequestMetrics
{
    public function __construct(private readonly RequestMetrics $metrics) {}

    public function handle(Request $request, Closure $next): Response
    {
        if (! config('services.metrics.enabled') || ! $request->is('api/*') || $request->is('api/metrics', 'api/health', 'api/health/*')) {
            return $next($request);
        }
        $start = hrtime(true);
        $response = $next($request);
        $this->metrics->record($response->getStatusCode(), (int) ((hrtime(true) - $start) / 1000));

        return $response;
    }
}
