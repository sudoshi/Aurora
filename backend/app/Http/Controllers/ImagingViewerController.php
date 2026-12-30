<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Models\Clinical\ImagingStudy;
use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\Imaging\ExampleScans;
use App\Services\Imaging\ImagingViewerSession;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Cookie;

/**
 * Access control for the optional OHIF viewer. nginx asks authorizeStudy()
 * before every image request; see docker/nginx/imaging/proxy.conf.template.
 */
class ImagingViewerController extends Controller
{
    private const COOKIE = 'aurora_imaging';

    public function __construct(
        private readonly ImagingViewerSession $sessions,
        private readonly ExampleScans $exampleScans,
    ) {}

    /** POST /api/imaging/viewer-session — exchange the bearer token for a viewer cookie. */
    public function store(Request $request): JsonResponse|Response
    {
        if (! config('imaging_viewer.enabled')) {
            return ApiResponse::error('The imaging viewer is not connected.', 404);
        }

        $token = $request->user()->currentAccessToken();
        if (! $token instanceof PersonalAccessToken) {
            return ApiResponse::error('An access token is required.', 403);
        }

        return response()->noContent()->withCookie(new Cookie(
            name: self::COOKIE,
            value: $this->sessions->issue($request->user(), $token),
            expire: now()->addMinutes(config('imaging_viewer.session_minutes')),
            path: '/orthanc/',
            secure: $request->isSecure() || app()->isProduction(),
            httpOnly: true,
            sameSite: Cookie::SAMESITE_STRICT,
        ));
    }

    /**
     * GET /api/imaging/viewer-authorization/{studyUid} — nginx auth_request target.
     *
     * Imaging is open to all clinicians (decision D1), but the PACS is shared
     * with other applications, so only studies registered in Aurora are allowed.
     * A synthetic site holds no real studies: only its listed example scans open.
     */
    public function authorizeStudy(Request $request, string $studyUid): Response
    {
        if (! config('imaging_viewer.enabled')) {
            return response('', 403);
        }

        $user = $this->sessions->resolve($request->cookies->get(self::COOKIE));
        if ($user === null) {
            return response('', 401);
        }

        $allowed = config('beta.synthetic')
            ? $this->exampleScans->contains($studyUid)
            : ImagingStudy::where('study_uid', $studyUid)->exists();
        if (! $allowed) {
            return response('', 403);
        }

        $this->auditView($request, $user, $studyUid);

        return response()->noContent();
    }

    /**
     * One row per user, study and window: a single CT makes hundreds of requests.
     * Unlike LogPhiAccess this fails closed — an unrecorded view is not served.
     */
    private function auditView(Request $request, User $user, string $studyUid): void
    {
        $key = "imaging-viewer-audit:{$user->id}:{$studyUid}";
        if (Cache::has($key)) {
            return;
        }

        // Parallel requests for a series must wait until the audit row exists.
        Cache::lock($key.':writing', 10)->block(5, function () use ($request, $user, $studyUid, $key) {
            if (Cache::has($key)) {
                return;
            }
            UserAuditLog::create([
                'user_id' => $user->id,
                'action' => 'phi.access',
                'feature' => 'imaging-viewer',
                'ip_address' => $request->ip(),
                'user_agent' => mb_substr((string) $request->userAgent(), 0, 1024) ?: null,
                'metadata' => ['study_uid' => $studyUid],
                'occurred_at' => now(),
            ]);
            Cache::put($key, true, now()->addMinutes(config('imaging_viewer.session_minutes')));
        });
    }
}
