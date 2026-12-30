<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Models\ClinicalCase;
use App\Services\AiServiceClient;
use App\Services\DecisionReviewService;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;

class AiDecisionController extends Controller
{
    use AuthorizesRequests;

    /**
     * POST /api/cases/{case}/decisions/draft
     *
     * Stage a decision draft for review by this user on the current case.
     */
    public function draft(int $case, DecisionReviewService $reviews): JsonResponse
    {
        $c = ClinicalCase::findOrFail($case);

        // Drafting an AI recommendation requires case access (CasePolicy).
        $this->authorize('view', $c);
        if (! AiServiceClient::modelConnected()) {
            return ApiResponse::error('AI drafting is disabled for the synthetic beta.', 403);
        }

        try {
            $resp = AiServiceClient::request()->timeout(120)->acceptJson()->withHeader('X-User-Id', (string) auth()->id())->post(
                rtrim(config('services.ai.base_url'), '/').'/api/ai/abby/draft-decision',
                ['case_id' => $c->id, 'patient_id' => $c->patient_id, 'clinical_question' => $c->clinical_question],
            );

            if (! $resp->successful()) {
                return ApiResponse::error('Decision draft unavailable', 502);
            }

            return ApiResponse::success($reviews->stage($c, (int) auth()->id(), $resp->json()));
        } catch (\Throwable $e) {
            Log::warning('AI decision draft failed', ['exception_type' => $e::class]);

            return ApiResponse::error('Decision draft unavailable', 502);
        }
    }
}
