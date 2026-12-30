<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Models\CaseTemplate;
use App\Models\ClinicalCase;
use App\Models\Session;
use App\Models\User;
use App\Services\BoardTemplateService;
use App\Services\CaseService;
use App\Services\CaseStateMachine;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CaseController extends Controller
{
    use AuthorizesRequests;

    public function __construct(
        private readonly CaseService $caseService,
        private readonly BoardTemplateService $boardTemplateService,
        private readonly CaseStateMachine $caseStateMachine,
    ) {}

    /**
     * GET /api/cases
     * List cases for the authenticated user (paginated, filterable).
     */
    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'status' => 'sometimes|string|in:draft,active,in_review,closed,archived',
            'specialty' => 'sometimes|string|in:oncology,surgical,rare_disease,complex_medical',
            'urgency' => 'sometimes|string|in:routine,urgent,emergent',
            'search' => 'sometimes|string|max:255',
            'per_page' => 'sometimes|integer|min:1|max:100',
        ]);

        $cases = $this->caseService->getCasesForUser(
            $request->user()->id,
            $request->only(['status', 'specialty', 'urgency', 'search', 'per_page']),
        );

        if ($request->input('status') === 'archived') {
            $cases->getCollection()->each(fn (ClinicalCase $case) => $case->setAttribute('can_restore', $request->user()->can('delete', $case)));
        }

        return ApiResponse::paginated($cases, 'Cases retrieved');
    }

    /**
     * POST /api/cases
     * Create a new clinical case.
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'specialty' => 'required|string|in:oncology,surgical,rare_disease,complex_medical',
            'urgency' => 'sometimes|string|in:routine,urgent,emergent',
            'case_type' => 'required|string|in:tumor_board,surgical_review,rare_disease,medical_complex',
            'patient_id' => 'nullable|integer|exists:clinical.patients,id',
            'clinical_question' => 'nullable|string|max:5000',
            'summary' => 'nullable|string|max:10000',
            'institution_id' => 'nullable|integer',
            'scheduled_at' => 'nullable|date',
            'template_id' => ['nullable', 'integer', 'exists:app.case_templates,id'],
            'structured_data' => ['nullable', 'array', 'max:50'],
            'structured_data.*' => ['nullable', 'string', 'max:10000'],
        ]);

        // Soft template binding: resolve the board template (if any), run SOFT
        // validation (warnings only, never rejects), and seed the case's initial
        // state from the template's state machine. Stateless templates leave state null.
        $warnings = [];

        if (! empty($validated['template_id'])) {
            $template = CaseTemplate::find($validated['template_id']);

            if ($template !== null) {
                $warnings = $this->boardTemplateService->validate(
                    $template,
                    $validated['structured_data'] ?? [],
                );
                $validated['state'] = $this->caseStateMachine->initialState($template);
            }
        }

        $case = $this->caseService->createCase($validated, $request->user()->id);

        return ApiResponse::success($case, 'Case created', 201, ['warnings' => $warnings]);
    }

    /**
     * GET /api/cases/{case}
     * Show a case with all relations.
     */
    public function show(int $case): JsonResponse
    {
        $clinicalCase = ClinicalCase::with([
            // Names only: the account record also holds contact and sign-in fields.
            'creator:id,name',
            'patient',
            'teamMembers.user:id,name,email',
            'annotations.user:id,name',
            'discussions.user:id,name',
            'discussions.replies.user:id,name',
            'documents',
            'decisions',
        ])->find($case);

        if (! $clinicalCase) {
            return ApiResponse::error('Case not found', 404);
        }

        $this->authorize('view', $clinicalCase);

        $clinicalCase->load('template');
        $clinicalCase->setAttribute('can_update', auth()->user()->can('update', $clinicalCase)
            && ! in_array($clinicalCase->status, ['archived', 'closed'], true));
        $clinicalCase->setAttribute('allowed_transitions', $this->caseStateMachine->nextStates($clinicalCase));
        $clinicalCase->setAttribute('agenda_sessions', Session::whereHas('sessionCases',
            fn ($query) => $query->where('case_id', $clinicalCase->id))
            ->where('status', '!=', 'cancelled')->orderByDesc('scheduled_at')
            ->get(['id', 'title', 'status']));

        return ApiResponse::success($clinicalCase, 'Case retrieved');
    }

    /**
     * PUT /api/cases/{case}
     * Update a case.
     */
    public function update(Request $request, int $case): JsonResponse
    {
        $clinicalCase = ClinicalCase::find($case);

        if (! $clinicalCase) {
            return ApiResponse::error('Case not found', 404);
        }

        $this->authorize('update', $clinicalCase);

        // A closed case is a record. Its status is the only field that may change, to reopen it.
        $isEnded = in_array($clinicalCase->status, ['archived', 'closed'], true);
        if ($isEnded && array_diff(array_keys($request->all()), ['status']) !== []) {
            return ApiResponse::error('This case is closed. Reopen it to make changes.', 422);
        }

        $validated = $request->validate([
            'title' => 'sometimes|string|max:255',
            'specialty' => 'sometimes|string|in:oncology,surgical,rare_disease,complex_medical',
            'urgency' => 'sometimes|string|in:routine,urgent,emergent',
            'status' => 'sometimes|string|in:draft,active,in_review,closed,archived',
            'case_type' => 'sometimes|string|in:tumor_board,surgical_review,rare_disease,medical_complex',
            'patient_id' => 'nullable|integer|exists:clinical.patients,id',
            'clinical_question' => 'nullable|string|max:5000',
            'summary' => 'nullable|string|max:10000',
            'institution_id' => 'nullable|integer',
            'scheduled_at' => 'nullable|date',
            'structured_data' => ['sometimes', 'array', 'max:50'],
            'structured_data.*' => ['nullable', 'string', 'max:10000'],
        ]);

        $warnings = [];
        if (array_key_exists('structured_data', $validated)) {
            if (! $clinicalCase->template) {
                return ApiResponse::error('Only cases with a board have these fields.', 422);
            }
            $warnings = $this->boardTemplateService->validate($clinicalCase->template, $validated['structured_data']);
        }
        $updated = $this->caseService->updateCase($clinicalCase, $validated);

        return ApiResponse::success($updated, 'Case updated', 200, ['warnings' => $warnings]);
    }

    /**
     * Move one step along the case board's configured workflow.
     */
    public function transition(Request $request, int $case): JsonResponse
    {
        $record = ClinicalCase::findOrFail($case);
        $this->authorize('update', $record);
        $input = $request->validate([
            'from' => 'required|string|max:100',
            'to' => 'required|string|max:100',
        ]);
        if ($record->state !== $input['from']) {
            return ApiResponse::error('The board stage has changed. Reload the case.', 409);
        }
        if (! in_array($input['to'], $this->caseStateMachine->nextStates($record), true)) {
            return ApiResponse::error('The requested stage is unavailable from the current stage.', 422);
        }

        try {
            $updated = $this->caseStateMachine->advance($record, $input['to']);
        } catch (\InvalidArgumentException) {
            return ApiResponse::error('The case changed while saving. Reload the case.', 409);
        }

        return ApiResponse::success($updated, 'Board stage updated');
    }

    /**
     * DELETE /api/cases/{case}
     * Soft delete / archive a case.
     */
    public function destroy(int $case): JsonResponse
    {
        $clinicalCase = ClinicalCase::find($case);

        if (! $clinicalCase) {
            return ApiResponse::error('Case not found', 404);
        }

        $this->authorize('delete', $clinicalCase);

        $this->caseService->archiveCase($clinicalCase);
        $clinicalCase->delete();

        return ApiResponse::success(null, 'Case archived');
    }

    /**
     * POST /api/cases/{case}/restore
     * Return an archived case to the active list. Reserved to its creator or an administrator.
     */
    public function restore(int $case): JsonResponse
    {
        $record = ClinicalCase::withTrashed()->findOrFail($case);
        $this->authorize('delete', $record);
        if ($record->status !== 'archived') {
            return ApiResponse::error('Only an archived case can be restored.', 422);
        }

        return ApiResponse::success($this->caseService->restoreCase($record), 'Case restored');
    }

    /**
     * Find active teammates by display name, excluding existing members.
     *
     * @queryParam q string required Part of a display name (2 to 80 characters).
     */
    public function teamCandidates(Request $request, int $case): JsonResponse
    {
        $record = ClinicalCase::findOrFail($case);
        $this->authorize('manageTeam', $record);
        $input = $request->validate(['q' => 'required|string|min:2|max:80']);
        $term = '%'.addcslashes($input['q'], '\\%_').'%';

        $candidates = User::query()
            ->where('is_active', true)
            ->where('id', '<>', $record->created_by)
            ->whereNotIn('id', $record->teamMembers()->select('user_id')->getQuery())
            ->where('name', 'ilike', $term)
            ->orderBy('name')->orderBy('id')->limit(15)
            ->get(['id', 'name']);

        return ApiResponse::success($candidates);
    }

    /**
     * POST /api/cases/{case}/team
     * Add a team member to a case.
     */
    public function addTeamMember(Request $request, int $case): JsonResponse
    {
        $clinicalCase = ClinicalCase::find($case);

        if (! $clinicalCase) {
            return ApiResponse::error('Case not found', 404);
        }

        $this->authorize('manageTeam', $clinicalCase);

        $validated = $request->validate([
            'user_id' => 'required|integer|exists:app.users,id,is_active,1',
            'role' => 'required|string|in:presenter,reviewer,observer,coordinator',
        ]);

        try {
            $member = $this->caseService->addTeamMember(
                $clinicalCase,
                (int) $validated['user_id'],
                $validated['role'],
            );

            return ApiResponse::success($member->load('user:id,name,email'), 'Team member added', 201);
        } catch (\InvalidArgumentException $e) {
            return ApiResponse::error($e->getMessage(), 409);
        }
    }

    /**
     * DELETE /api/cases/{case}/team/{user}
     * Remove a team member from a case.
     */
    public function removeTeamMember(int $case, int $user): JsonResponse
    {
        $clinicalCase = ClinicalCase::find($case);

        if (! $clinicalCase) {
            return ApiResponse::error('Case not found', 404);
        }

        $this->authorize('manageTeam', $clinicalCase);

        try {
            $this->caseService->removeTeamMember($clinicalCase, $user);

            return ApiResponse::success(null, 'Team member removed');
        } catch (\InvalidArgumentException $e) {
            return ApiResponse::error($e->getMessage(), 422);
        }
    }
}
