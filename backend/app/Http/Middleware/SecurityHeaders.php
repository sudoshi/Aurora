<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class SecurityHeaders
{
    /**
     * Handle an incoming request.
     *
     * @return mixed
     */
    public function handle(Request $request, Closure $next)
    {
        $response = $next($request);

        // Standard security headers
        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('X-Frame-Options', 'DENY');
        $response->headers->set('X-XSS-Protection', '1; mode=block');
        $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
        $response->headers->set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
        $response->headers->set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

        // Content Security Policy
        if (app()->environment('local')) {
            // Artisan serves the SPA on a different port from the local socket.
            // Only add the explicitly configured loopback Reverb destination.
            $connect = "connect-src 'self' ws://localhost:5173 wss://localhost:5173 http://localhost:5173";
            $socket = config('broadcasting.connections.reverb.options');
            $host = $socket['host'] ?? null;
            $port = (int) ($socket['port'] ?? 0);
            if (config('broadcasting.default') === 'reverb'
                && in_array($host, ['127.0.0.1', 'localhost'], true)
                && $port > 0 && $port <= 65535) {
                $scheme = ($socket['scheme'] ?? 'https') === 'https' ? 'wss' : 'ws';
                $connect .= " {$scheme}://{$host}:{$port}";
            }
            $csp = implode('; ', [
                "default-src 'self'",
                "script-src 'self' 'unsafe-inline' 'unsafe-eval' http://localhost:5173",
                "style-src 'self' 'unsafe-inline'",
                "img-src 'self' data: blob:",
                "font-src 'self'",
                $connect,
                "frame-src 'self'",
                "object-src 'none'",
                "base-uri 'self'",
                "form-action 'self'",
                "frame-ancestors 'none'",
            ]);
        } else {
            $csp = implode('; ', [
                "default-src 'self'",
                "script-src 'self'",
                "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
                "img-src 'self' data: blob:",
                "font-src 'self' https://fonts.gstatic.com",
                "connect-src 'self' ws: wss:",
                "frame-src 'self'",
                "object-src 'none'",
                "base-uri 'self'",
                "form-action 'self'",
                "frame-ancestors 'none'",
            ]);
        }

        $response->headers->set('Content-Security-Policy', $csp);

        return $response;
    }
}
