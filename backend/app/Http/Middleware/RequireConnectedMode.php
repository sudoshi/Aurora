<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** The isolated site accepts assigned local accounts only, including behind a different proxy. */
final class RequireConnectedMode
{
    public function handle(Request $request, Closure $next, string $mode = 'disabled'): Response
    {
        if (! config('beta.synthetic') || ($mode === 'read-only' && $request->isMethodSafe())) {
            return $next($request);
        }

        return response()->json([
            'success' => false,
            'message' => 'This synthetic beta uses assigned local accounts. External providers are disabled.',
        ], 403);
    }
}
