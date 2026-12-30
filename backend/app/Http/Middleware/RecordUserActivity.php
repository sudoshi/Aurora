<?php

namespace App\Http\Middleware;

use App\Models\UserAuditLog;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Records authenticated API access events for the user audit trail.
 * Only logs on first access per (user, feature, hour) to avoid flooding.
 */
class RecordUserActivity
{
    /** API path prefixes -> feature slugs */
    private const FEATURE_MAP = [
        'admin/users' => 'admin.users',
        'admin/roles' => 'admin.roles',
        'admin/system-health' => 'admin.system-health',
        'admin/ai-providers' => 'admin.ai-providers',
        'admin/user-audit' => 'admin.user-audit',
        'admin' => 'admin',
        'commons' => 'commons',
        // PHI endpoints (patients/imaging/genomics/...) are ALSO audited
        // per-request by LogPhiAccess (action 'phi.access' for reads,
        // 'phi.write' for mutations). This middleware instead records a
        // throttled 'api_access' activity (one row per user/feature/hour) for
        // general usage analytics. The two are intentionally distinct concerns.
        'patients' => 'patients',
    ];

    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        // Only track authenticated requests
        $user = $request->user();
        if (! $user) {
            return $response;
        }

        // Skip auth endpoints (handled explicitly in AuthController)
        $path = ltrim($request->path(), '/');
        if (str_starts_with($path, 'api/auth/')) {
            return $response;
        }

        // Resolve to a feature slug
        $apiPath = preg_replace('/^api\//', '', $path) ?? $path;
        $feature = $this->resolveFeature($apiPath);

        if ($feature === null) {
            return $response;
        }

        // Throttle: one entry per (user, feature) per hour to avoid log flood
        try {
            $this->record($request, $user->id, $feature);
        } catch (\Throwable $e) {
            // Usage counts must never fail the request they describe.
            report($e);
        }

        return $response;
    }

    private function record(Request $request, int $userId, string $feature): void
    {
        $recentKey = "audit:{$userId}:{$feature}:".now()->format('Y-m-d-H');
        if (! cache()->add($recentKey, 1, 3600)) {
            return;
        }

        UserAuditLog::create([
            'user_id' => $userId,
            'action' => 'api_access',
            'feature' => $feature,
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
            'metadata' => [
                'method' => $request->method(),
                'path' => $request->path(),
            ],
        ]);
    }

    private function resolveFeature(string $path): ?string
    {
        foreach (self::FEATURE_MAP as $prefix => $slug) {
            if (str_starts_with($path, $prefix)) {
                return $slug;
            }
        }

        return null;
    }
}
