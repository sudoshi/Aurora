<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Models\ClinicalCase;
use App\Models\Session;
use App\Models\SessionCase;
use App\Models\SessionParticipant;
use App\Models\User;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class SessionController extends Controller
{
    use AuthorizesRequests;

    /**
     * GET /api/sessions
     * List sessions (paginated, filterable by status/type, upcoming first).
     */
    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'status' => 'sometimes|string|in:scheduled,live,completed,cancelled',
            'session_type' => 'sometimes|string|in:tumor_board,mdc,surgical_planning,grand_rounds,ad_hoc',
            'per_page' => 'sometimes|integer|min:1|max:100',
        ]);

        $query = Session::with(['creator:id,name'])
            ->withCount(['sessionCases', 'participants' => fn ($query) => $query->whereNull('left_at')])
            ->when($request->input('status'), fn ($q, $status) => $q->where('status', $status))
            ->when($request->input('session_type'), fn ($q, $type) => $q->byType($type))
            ->orderByRaw("CASE WHEN status = 'live' THEN 0 WHEN status = 'scheduled' THEN 1 ELSE 2 END")
            ->orderBy('scheduled_at');

        $sessions = $query->paginate((int) $request->input('per_page', 20));

        return ApiResponse::paginated($sessions, 'Sessions retrieved');
    }

    /**
     * POST /api/sessions
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'description' => 'nullable|string',
            'scheduled_at' => 'required|date|after:now',
            'duration_minutes' => 'sometimes|integer|min:5|max:480',
            'session_type' => 'required|string|in:tumor_board,mdc,surgical_planning,grand_rounds,ad_hoc',
            'institution_id' => 'nullable|integer',
            'notes' => 'nullable|string',
        ]);

        $validated['created_by'] = $request->user()->id;
        $validated['status'] = 'scheduled';

        $session = Session::create($validated);
        $session->load('creator:id,name');

        return ApiResponse::success($session, 'Session created', 201);
    }

    /**
     * GET /api/sessions/{session}
     */
    public function show(Request $request, Session $session): JsonResponse
    {
        $session->load([
            'sessionCases' => fn ($query) => $query->orderBy('order')->orderBy('id'),
            'sessionCases.clinicalCase',
            'sessionCases.presenter:id,name',
            'participants.user:id,name,email',
            'creator:id,name',
        ]);

        // Joining a session is open to everyone, so it must not reveal case
        // content: each case is shown only to users who may open that case.
        $user = $request->user();
        $session->sessionCases->each(function (SessionCase $sessionCase) use ($user): void {
            if ($sessionCase->clinicalCase && $user->cannot('view', $sessionCase->clinicalCase)) {
                $sessionCase->setRelation('clinicalCase', null);
            }
        });

        return ApiResponse::success($session, 'Session retrieved');
    }

    /**
     * PUT/PATCH /api/sessions/{session}
     */
    public function update(Request $request, Session $session): JsonResponse
    {
        $this->authorize('manage', $session);

        $validated = $request->validate([
            'title' => 'sometimes|string|max:255',
            'description' => 'nullable|string',
            'scheduled_at' => 'sometimes|date',
            'duration_minutes' => 'sometimes|integer|min:5|max:480',
            'session_type' => 'sometimes|string|in:tumor_board,mdc,surgical_planning,grand_rounds,ad_hoc',
            'institution_id' => 'nullable|integer',
            'notes' => 'nullable|string',
        ]);

        $session->update($validated);
        $session->load('creator:id,name');

        return ApiResponse::success($session, 'Session updated');
    }

    /**
     * DELETE /api/sessions/{session}
     */
    public function destroy(Session $session): JsonResponse
    {
        $this->authorize('manage', $session);

        $session->delete();

        return ApiResponse::success(null, 'Session deleted');
    }

    /**
     * POST /api/sessions/{session}/start
     */
    public function start(Session $session): JsonResponse
    {
        $this->authorize('manage', $session);

        if (! Session::whereKey($session->id)->where('status', 'scheduled')->update([
            'status' => 'live',
            'started_at' => now(),
        ])) {
            return ApiResponse::error('Only scheduled sessions can be started', 422);
        }

        return ApiResponse::success($session->refresh(), 'Session started');
    }

    /** Cancel an upcoming session while preserving its agenda and history. */
    public function cancel(Session $session): JsonResponse
    {
        $this->authorize('manage', $session);
        if (! Session::whereKey($session->id)->where('status', 'scheduled')->update(['status' => 'cancelled'])) {
            return ApiResponse::error('Only scheduled sessions can be cancelled', 422);
        }

        return ApiResponse::success($session->refresh(), 'Session cancelled');
    }

    /**
     * POST /api/sessions/{session}/end
     */
    public function end(Session $session): JsonResponse
    {
        $this->authorize('manage', $session);

        if (! Session::whereKey($session->id)->where('status', 'live')->update([
            'status' => 'completed',
            'ended_at' => now(),
        ])) {
            return ApiResponse::error('Only live sessions can be ended', 422);
        }

        return ApiResponse::success($session->refresh(), 'Session ended');
    }

    /** Replace the order atomically using clinical case IDs, not agenda row IDs. */
    public function reorderCases(Request $request, Session $session): JsonResponse
    {
        $this->authorize('manage', $session);
        $input = $request->validate([
            'case_ids' => ['required', 'array', 'list', 'max:500'],
            'case_ids.*' => ['required', 'integer', 'min:1', 'distinct'],
        ]);
        $ordered = array_map('intval', $input['case_ids']);

        return DB::transaction(function () use ($session, $ordered) {
            $current = Session::lockForUpdate()->findOrFail($session->id);
            if (! in_array($current->status, ['scheduled', 'live'], true)) {
                return ApiResponse::error('The session agenda is closed.', 422);
            }
            $rows = $current->sessionCases()->lockForUpdate()->get()->keyBy('case_id');
            if ($rows->count() !== count($ordered) || array_diff($ordered, $rows->keys()->all())) {
                return ApiResponse::error('Provide each case from the current agenda exactly once.', 422);
            }
            foreach ($ordered as $offset => $id) {
                $rows->get($id)->update(['order' => $offset + 1]);
            }

            return ApiResponse::success(['case_ids' => $ordered], 'Session agenda reordered');
        });
    }

    /**
     * POST /api/sessions/{session}/cases
     */
    public function addCase(Request $request, Session $session): JsonResponse
    {
        if (! in_array($session->status, ['scheduled', 'live'], true)) {
            return ApiResponse::error('The session agenda is closed.', 422);
        }
        $validated = $request->validate([
            'case_id' => 'required|integer|exists:app.cases,id',
            'order' => 'sometimes|integer|min:0',
            'presenter_id' => 'nullable|integer|exists:app.users,id',
            'time_allotted_minutes' => 'sometimes|integer|min:1|max:120',
        ]);

        // Any clinician may submit a case to a session, but only one they can open.
        $this->authorize('view', ClinicalCase::findOrFail($validated['case_id']));

        $validated['session_id'] = $session->id;

        $existing = SessionCase::where('session_id', $session->id)
            ->where('case_id', $validated['case_id'])
            ->exists();

        if ($existing) {
            return ApiResponse::error('Case already added to this session', 422);
        }

        $sessionCase = SessionCase::create($validated);
        $sessionCase->load('clinicalCase', 'presenter:id,name');

        return ApiResponse::success($sessionCase, 'Case added to session', 201);
    }

    /**
     * PATCH /api/sessions/{session}/cases/{sessionCase}
     */
    public function updateCase(Request $request, Session $session, SessionCase $sessionCase): JsonResponse
    {
        if (! in_array($session->status, ['scheduled', 'live'], true)) {
            return ApiResponse::error('The session agenda is closed.', 422);
        }
        if ($sessionCase->session_id !== $session->id) {
            return ApiResponse::error('Session case does not belong to this session', 404);
        }

        $this->authorize('manage', $session);

        $validated = $request->validate([
            'order' => 'sometimes|integer|min:0',
            'presenter_id' => 'nullable|integer|exists:app.users,id',
            'time_allotted_minutes' => 'sometimes|integer|min:1|max:120',
            'status' => 'sometimes|string|in:pending,presenting,discussed,skipped',
        ]);

        $sessionCase->update($validated);

        return ApiResponse::success($sessionCase, 'Session case updated');
    }

    /**
     * DELETE /api/sessions/{session}/cases/{sessionCase}
     */
    public function removeCase(Request $request, Session $session, SessionCase $sessionCase): JsonResponse
    {
        if (! in_array($session->status, ['scheduled', 'live'], true)) {
            return ApiResponse::error('The session agenda is closed.', 422);
        }
        if ($sessionCase->session_id !== $session->id) {
            return ApiResponse::error('Session case does not belong to this session', 404);
        }

        // The session's manager, or anyone who may open the case, can withdraw it.
        $user = $request->user();
        $canWithdraw = $sessionCase->clinicalCase && $user->can('view', $sessionCase->clinicalCase);
        if (! $canWithdraw) {
            $this->authorize('manage', $session);
        }

        $sessionCase->delete();

        return ApiResponse::success(null, 'Case removed from session');
    }

    /** Invite an active user. Invitation is distinct from recorded attendance. */
    public function invite(Request $request, Session $session): JsonResponse
    {
        $this->authorize('manage', $session);
        $input = $request->validate([
            'user_id' => ['required', 'integer', Rule::exists(User::class, 'id')->where('is_active', true)],
            'role' => 'required|string|in:moderator,presenter,reviewer,observer',
        ]);

        return $this->enroll($session, (int) $input['user_id'], $input['role'], false);
    }

    /** Remove an invitation or end attendance. Keep the participation record. */
    public function removeParticipant(Session $session, int $userId): JsonResponse
    {
        $this->authorize('manage', $session);
        if (! in_array($session->status, ['scheduled', 'live'], true)) {
            return ApiResponse::error('The session is closed.', 422);
        }
        if (! $session->participants()->where('user_id', $userId)->whereNull('left_at')->update(['left_at' => now()])) {
            return ApiResponse::error('Participant not found in this session.', 404);
        }

        return ApiResponse::success(null, 'Participant removed');
    }

    /** Join, accept an invitation or return after leaving. */
    public function join(Request $request, Session $session): JsonResponse
    {
        $validated = $request->validate([
            'role' => 'sometimes|string|in:moderator,presenter,reviewer,observer',
        ]);

        return $this->enroll($session, $request->user()->id, $validated['role'] ?? 'observer', true);
    }

    private function enroll(Session $session, int $userId, string $role, bool $attending): JsonResponse
    {
        return DB::transaction(function () use ($session, $userId, $role, $attending) {
            $current = Session::lockForUpdate()->findOrFail($session->id);
            if (! in_array($current->status, ['scheduled', 'live'], true)) {
                return ApiResponse::error('The session is closed.', 422);
            }

            $participant = SessionParticipant::firstOrNew(['session_id' => $current->id, 'user_id' => $userId]);
            if ($participant->exists && $participant->left_at === null) {
                if (! $attending || $participant->joined_at !== null) {
                    return ApiResponse::error('Already part of this session.', 422);
                }
                $role = $participant->role;
            }
            $participant->fill([
                'role' => $role,
                'joined_at' => $attending ? now() : null,
                'left_at' => null,
            ])->save();
            $participant->load('user:id,name,email');

            return ApiResponse::success($participant, $attending ? 'Joined session' : 'Participant invited', 201);
        });
    }

    /**
     * POST /api/sessions/{session}/leave
     */
    public function leave(Request $request, Session $session): JsonResponse
    {
        $participant = SessionParticipant::where('session_id', $session->id)
            ->where('user_id', $request->user()->id)
            ->whereNull('left_at')
            ->first();

        if (! $participant) {
            return ApiResponse::error('Not a participant in this session', 404);
        }

        $participant->update(['left_at' => now()]);

        return ApiResponse::success($participant, 'Left session');
    }
}
