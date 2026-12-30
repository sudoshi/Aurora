<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Models\CaseDiscussion;
use App\Models\ClinicalCase;
use App\Rules\ValidRecordRef;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CaseDiscussionController extends Controller
{
    use AuthorizesRequests;

    /**
     * GET /api/cases/{case}/discussions
     * List discussions for a case (threaded: top-level with nested replies).
     */
    public function index(int $case): JsonResponse
    {
        $clinicalCase = ClinicalCase::find($case);

        if (! $clinicalCase) {
            return ApiResponse::error('Case not found', 404);
        }

        $this->authorize('view', $clinicalCase);

        $discussions = CaseDiscussion::where('case_id', $case)
            ->whereNull('parent_id')
            ->with(['user:id,name', 'attachments', 'replies.user:id,name', 'replies.attachments'])
            ->orderBy('created_at', 'asc')
            ->get();

        return ApiResponse::success($discussions, 'Discussions retrieved');
    }

    /**
     * POST /api/cases/{case}/discussions
     * Create a discussion post (with optional parent_id for threading).
     */
    public function store(Request $request, int $case): JsonResponse
    {
        $clinicalCase = ClinicalCase::find($case);

        if (! $clinicalCase) {
            return ApiResponse::error('Case not found', 404);
        }

        $this->authorize('view', $clinicalCase);

        $validated = $request->validate([
            'content' => 'required|string|max:5000',
            'parent_id' => 'nullable|integer|exists:app.case_discussions,id',
            'domain' => 'nullable|string|in:condition,medication,procedure,measurement,observation,genomic,imaging,general',
            'record_ref' => ['nullable', 'string', new ValidRecordRef],
        ]);

        // If parent_id is provided, verify it belongs to this case
        if (! empty($validated['parent_id'])) {
            $parent = CaseDiscussion::where('id', $validated['parent_id'])
                ->where('case_id', $case)
                ->first();

            if (! $parent) {
                return ApiResponse::error('Parent discussion not found in this case', 422);
            }
        }

        $discussion = CaseDiscussion::create([
            'case_id' => $case,
            'user_id' => $request->user()->id,
            'parent_id' => $validated['parent_id'] ?? null,
            'content' => $validated['content'],
            // The patient record lists comments by patient, so every comment carries it.
            'patient_id' => $clinicalCase->patient_id,
            'domain' => $validated['domain'] ?? null,
            'record_ref' => $validated['record_ref'] ?? null,
        ]);

        return ApiResponse::success(
            $discussion->load(['user:id,name', 'attachments']),
            'Discussion created',
            201,
        );
    }
}
