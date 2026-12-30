<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Services\WorkspaceOverviewService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class WorkspaceController extends Controller
{
    public function __construct(private readonly WorkspaceOverviewService $workspace) {}

    /**
     * GET /api/workspace/overview
     *
     * Open work for the signed-in user: sessions, votes, tasks and follow-ups.
     */
    public function overview(Request $request): JsonResponse
    {
        return ApiResponse::success($this->workspace->overview($request->user()));
    }

    /**
     * GET /api/workspace/patients
     *
     * The roster with record counts per type and events per month.
     */
    public function patients(Request $request): JsonResponse
    {
        return ApiResponse::success($this->workspace->patients($request->user()))
            ->header('Cache-Control', 'private, no-store');
    }
}
