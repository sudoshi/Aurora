<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RequireDiscoveryEnabled
{
    public function handle(Request $request, Closure $next, string $channel): Response
    {
        if (config('beta.synthetic') || ! in_array($channel, ['beacon', 'mme'], true)
            || config("services.{$channel}.enabled") !== true) {
            return response()->json(['message' => 'Discovery is not enabled.'], 404);
        }

        return $next($request);
    }
}
