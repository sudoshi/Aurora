<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Applies after Sanctum authentication to the API and broadcast handshake. */
final class RequireAssignedAccount
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! config('beta.synthetic')) {
            return $next($request);
        }

        $user = $request->user();
        if (! $user?->is_active) {
            return response()->json(['message' => 'Account unavailable.'], 401);
        }

        if ($user->must_change_password && ! $request->is(
            'api/auth/user', 'api/auth/change-password', 'api/auth/logout'
        )) {
            return response()->json([
                'message' => 'Change your initial password before continuing.',
                'must_change_password' => true,
            ], 403);
        }

        return $next($request);
    }
}
