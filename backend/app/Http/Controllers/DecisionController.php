<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Models\CaseTeamMember;
use App\Models\ClinicalCase;
use App\Models\Decision;
use App\Models\DecisionVote;
use App\Models\FollowUp;
use App\Models\Session;
use App\Services\AiServiceClient;
use App\Services\DecisionReviewService;
use App\Services\Packs\CardiacHeartTeamPack;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class DecisionController extends Controller
{
    use AuthorizesRequests;

    /**
     * GET /api/decisions/dashboard — decisions across the cases the user can open
     */
    public function dashboard(Request $request): JsonResponse
    {
        $decisions = $this->decisionPage($request, Decision::with('clinicalCase:id,title')->visibleTo($request->user())->inOpenableCase());

        return ApiResponse::success($decisions, 'Decisions retrieved');
    }

    /**
     * GET /api/cases/{case}/decisions
     */
    public function index(Request $request, int $case): JsonResponse
    {
        $clinicalCase = ClinicalCase::find($case);

        if (! $clinicalCase) {
            return ApiResponse::error('Case not found', 404);
        }

        $this->authorize('view', $clinicalCase);

        $decisions = $this->decisionPage($request, Decision::where('case_id', $case));

        return ApiResponse::paginated($decisions, 'Decisions retrieved');
    }

    /** @param Builder<Decision> $query */
    private function decisionPage(Request $request, Builder $query): LengthAwarePaginator
    {
        $request->validate([
            'status' => 'sometimes|in:proposed,under_review,approved,rejected,deferred',
            'decision_type' => 'sometimes|string|max:64',
            'urgency' => 'sometimes|in:routine,urgent,emergent',
            'session_id' => 'sometimes|integer|min:1',
            'patient_id' => 'sometimes|integer|min:1',
        ]);
        $page = $query->with(['proposer:id,name', 'votes:id,decision_id,vote', 'followUps.assignee:id,name'])
            ->where($request->only(['status', 'decision_type', 'urgency', 'session_id', 'patient_id']))
            ->orderByDesc('created_at')->orderByDesc('id')
            ->paginate(max(1, min(100, $request->integer('per_page', 20))));

        return $page->through(function (Decision $decision) {
            $decision->setAttribute('votes_count', $decision->votes->count());
            $decision->setAttribute('votes_summary', array_replace(
                ['agree' => 0, 'disagree' => 0, 'abstain' => 0],
                $decision->votes->countBy('vote')->all()
            ));
            $decision->setAttribute('follow_ups_count', $decision->followUps->count());

            return $decision->unsetRelation('votes');
        });
    }

    public function show(Decision $decision): JsonResponse
    {
        $this->authorizeCaseAccess($decision->case_id);

        return ApiResponse::success($decision->load(['proposer:id,name', 'votes.user:id,name', 'followUps.assignee:id,name']));
    }

    public function votes(Decision $decision): JsonResponse
    {
        $this->authorizeCaseAccess($decision->case_id);

        return ApiResponse::success($decision->votes()->with('user:id,name')->get());
    }

    public function followUps(Decision $decision): JsonResponse
    {
        $this->authorizeCaseAccess($decision->case_id);

        return ApiResponse::success($decision->followUps()->with('assignee:id,name')->get());
    }

    /**
     * POST /api/cases/{case}/decisions
     */
    public function store(Request $request, int $case, DecisionReviewService $reviews): JsonResponse
    {
        $clinicalCase = ClinicalCase::find($case);

        if (! $clinicalCase) {
            return ApiResponse::error('Case not found', 404);
        }

        $this->authorize('view', $clinicalCase);
        if ($this->isObserver($request, $clinicalCase->id)) {
            return ApiResponse::error('Observers cannot propose a decision', 403);
        }

        if (! AiServiceClient::modelConnected() && ($request->boolean('ai_generated') || $request->filled('draft_id')
            || $request->hasAny(['ai_model', 'ai_confidence', 'ai_rationale', 'ai_sources', 'ai_review']))) {
            return ApiResponse::error('AI drafting is disabled for the synthetic beta.', 403);
        }

        // Legacy clients may submit field names from the original draft
        // response. Resolve aliases before validation so they obey the same rules.
        if ($request->boolean('ai_generated')) {
            $request->merge([
                'ai_model' => $request->input('ai_model') ?? $request->input('model'),
                'ai_confidence' => $request->input('ai_confidence') ?? $request->input('confidence'),
                'ai_sources' => $request->input('ai_sources') ?? $request->input('sources'),
            ]);
        }

        $validated = $request->validate([
            'session_id' => 'nullable|integer|exists:app.clinical_sessions,id',
            'decision_type' => 'required|string|in:treatment_recommendation,diagnostic_workup,referral,monitoring_plan,palliative,other',
            'recommendation' => 'required|string',
            'rationale' => 'nullable|string',
            'guideline_reference' => 'nullable|string|max:255',
            'urgency' => 'sometimes|string|in:routine,urgent,emergent',
            'board_review' => 'sometimes|required|array:candidacy,optimization_plan,procedural_plan,follow_up_plan',
            'board_review.candidacy' => 'required_with:board_review|string|in:undecided,candidate,deferred,not_candidate',
            'board_review.optimization_plan' => 'nullable|string|max:2000',
            'board_review.procedural_plan' => 'nullable|string|max:2000',
            'board_review.follow_up_plan' => 'nullable|string|max:2000',
            'ai_generated' => 'sometimes|boolean',
            'draft_id' => 'required_with:ai_review|uuid|prohibited_unless:ai_generated,true',
            'ai_review' => 'required_with:draft_id|array:evidence_reviewed,accepted_source_indices,reviewer_confidence',
            'ai_review.evidence_reviewed' => 'required_with:draft_id|in:1,true',
            'ai_review.accepted_source_indices' => 'present_with:draft_id|array|list|max:60',
            'ai_review.accepted_source_indices.*' => 'integer|min:0|distinct',
            'ai_review.reviewer_confidence' => 'nullable|numeric|between:0,1',
            'ai_model' => 'nullable|string|max:255',
            'ai_confidence' => 'nullable|numeric|between:0,1',
            'ai_rationale' => 'nullable|string',
            'ai_sources' => 'nullable|array|list|max:60',
            'ai_sources.*.id' => 'required_with:ai_sources|string',
        ]);

        if (isset($validated['board_review']) && $clinicalCase->template?->slug !== CardiacHeartTeamPack::SLUG) {
            return ApiResponse::error('Heart Team reviews require the Cardiac Heart Team board.', 422);
        }

        if (isset($validated['session_id']) && ! Session::whereKey($validated['session_id'])
            ->where('status', '!=', 'cancelled')
            ->whereHas('sessionCases', fn ($query) => $query->where('case_id', $case))->exists()) {
            return ApiResponse::error('Choose a session with this case on its agenda.', 422);
        }

        $validated['case_id'] = $case;
        $validated['patient_id'] = $clinicalCase->patient_id;
        $validated['proposed_by'] = $request->user()->id;
        $validated['status'] = 'proposed';

        if (isset($validated['draft_id'])) {
            $decision = $reviews->record($validated);
        } else {
            // Keep older integrations readable. Only a server-staged draft
            // produces verified review metrics.
            unset($validated['ai_review']);
            if (! empty($validated['ai_generated'])) {
                $validated['ai_drafted_at'] = now();
            }
            $decision = Decision::create($validated);
        }
        $decision->load('proposer:id,name', 'session:id,title');

        return ApiResponse::success($decision, 'Decision proposed', 201);
    }

    /**
     * PATCH /api/decisions/{decision}
     */
    public function update(Request $request, Decision $decision): JsonResponse
    {
        $this->authorizeCaseAccess($decision->case_id);

        if ($this->isObserver($request, $decision->case_id)) {
            return ApiResponse::error('Observers cannot edit a decision', 403);
        }

        $validated = $request->validate([
            'recommendation' => 'sometimes|string',
            'rationale' => 'nullable|string',
            'guideline_reference' => 'nullable|string|max:255',
            'decision_type' => 'sometimes|string|in:treatment_recommendation,diagnostic_workup,referral,monitoring_plan,palliative,other',
            'urgency' => 'sometimes|string|in:routine,urgent,emergent',
        ]);

        return $this->whileOpen($decision, function (Decision $open) use ($validated) {
            $open->update($validated);

            return ApiResponse::success($open->load('proposer:id,name'), 'Decision updated');
        });
    }

    /**
     * POST /api/decisions/{decision}/vote
     */
    public function vote(Request $request, Decision $decision): JsonResponse
    {
        $this->authorizeCaseAccess($decision->case_id);

        if ($this->isObserver($request, $decision->case_id)) {
            return ApiResponse::error('Observers cannot vote on a decision', 403);
        }

        $validated = $request->validate([
            'vote' => 'required|string|in:agree,disagree,abstain',
            'comment' => 'nullable|string',
        ]);

        return $this->whileOpen($decision, function (Decision $open) use ($request, $validated) {
            $vote = DecisionVote::updateOrCreate(
                ['decision_id' => $open->id, 'user_id' => $request->user()->id],
                ['vote' => $validated['vote'], 'comment' => $validated['comment'] ?? null],
            );

            return ApiResponse::success($vote->load('user:id,name'), 'Vote recorded');
        });
    }

    /**
     * POST /api/decisions/{decision}/finalize
     */
    public function finalize(Request $request, Decision $decision): JsonResponse
    {
        $this->authorizeCaseAccess($decision->case_id);

        if ($this->isObserver($request, $decision->case_id)) {
            return ApiResponse::error('Observers cannot finalize a decision', 403);
        }

        $validated = $request->validate([
            'status' => 'required|string|in:approved,rejected,deferred',
        ]);

        return $this->whileOpen($decision, function (Decision $open) use ($request, $validated) {
            $open->update([
                'status' => $validated['status'],
                'finalized_at' => now(),
                'finalized_by' => $request->user()->id,
            ]);

            return ApiResponse::success($open->load('finalizer:id,name', 'votes.user:id,name'), 'Decision finalized');
        });
    }

    /**
     * POST /api/decisions/{decision}/follow-ups
     */
    public function addFollowUp(Request $request, Decision $decision): JsonResponse
    {
        $this->authorizeCaseAccess($decision->case_id);

        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'description' => 'nullable|string',
            'assigned_to' => 'nullable|integer|exists:app.users,id',
            'due_date' => 'nullable|date',
        ]);

        $validated['decision_id'] = $decision->id;
        $validated['patient_id'] = $decision->patient_id;
        $validated['status'] = 'pending';

        $followUp = FollowUp::create($validated);
        $followUp->load('assignee:id,name');

        return ApiResponse::success($followUp, 'Follow-up created', 201);
    }

    /**
     * PATCH /api/follow-ups/{followUp}
     */
    public function updateFollowUp(Request $request, FollowUp $followUp): JsonResponse
    {
        $this->authorizeCaseAccess($followUp->decision?->case_id);

        $validated = $request->validate([
            'title' => 'sometimes|string|max:255',
            'description' => 'nullable|string',
            'assigned_to' => 'nullable|integer|exists:app.users,id',
            'due_date' => 'nullable|date',
            'status' => 'sometimes|string|in:pending,in_progress,completed,cancelled',
        ]);

        if (isset($validated['status']) && $validated['status'] !== $followUp->status) {
            $validated['completed_at'] = $validated['status'] === 'completed' ? now() : null;
        }

        $followUp->update($validated);
        $followUp->load('assignee:id,name');

        return ApiResponse::success($followUp, 'Follow-up updated');
    }

    /**
     * An approved or rejected decision is the record of what the board decided, so
     * its text, votes and outcome stay fixed. A deferred decision can come back.
     * The row lock keeps two people from finalizing, or voting, at the same moment.
     *
     * @param  Closure(Decision): JsonResponse  $change
     */
    private function whileOpen(Decision $decision, Closure $change): JsonResponse
    {
        return DB::transaction(function () use ($decision, $change) {
            $open = Decision::lockForUpdate()->findOrFail($decision->id);

            return in_array($open->status, ['approved', 'rejected'], true)
                ? ApiResponse::error('This decision is final. Propose a new decision to change it.', 409)
                : $change($open);
        });
    }

    /** An observer follows the case without taking part in its decisions. */
    private function isObserver(Request $request, int $caseId): bool
    {
        return ! $request->user()->hasRole(['admin', 'super-admin'])
            && CaseTeamMember::where('case_id', $caseId)
                ->where('user_id', $request->user()->id)->where('role', 'observer')->exists();
    }

    /**
     * Resolve the parent case for a decision/follow-up and ensure the
     * acting user has case access (creator, invited team member, or admin).
     */
    private function authorizeCaseAccess(?int $caseId): void
    {
        if ($caseId === null) {
            abort(404);
        }

        $clinicalCase = ClinicalCase::findOrFail($caseId);

        $this->authorize('view', $clinicalCase);
    }
}
