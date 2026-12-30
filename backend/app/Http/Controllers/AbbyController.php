<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Models\AbbyConversation;
use App\Models\AbbyMessage;
use App\Models\AbbyUserProfile;
use App\Services\AiServiceClient;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AbbyController extends Controller
{
    /**
     * List conversations for the authenticated user.
     */
    public function conversations(Request $request)
    {
        $conversations = AbbyConversation::where('user_id', $request->user()->id)
            ->withCount('messages')
            ->orderByDesc('updated_at')
            ->paginate(max(1, min(100, $request->integer('per_page', 20))));

        return ApiResponse::success($conversations);
    }

    /**
     * Show a single conversation with its messages.
     */
    public function showConversation(Request $request, int $id)
    {
        $conversation = AbbyConversation::where('user_id', $request->user()->id)
            ->where('id', $id)
            ->with(['messages' => fn ($q) => $q->orderBy('id')])
            ->firstOrFail();

        return ApiResponse::success($conversation);
    }

    /**
     * Create a new conversation.
     */
    public function createConversation(Request $request)
    {
        $request->validate([
            'title' => 'nullable|string|max:255',
            'page_context' => 'nullable|string|max:64',
        ]);

        $conversation = AbbyConversation::create([
            'user_id' => $request->user()->id,
            'title' => $request->input('title', 'New Conversation'),
            'page_context' => $request->input('page_context') ?? 'general',
        ]);

        return ApiResponse::success($conversation, 'Conversation created', 201);
    }

    /**
     * Delete a conversation and its messages.
     */
    public function deleteConversation(Request $request, int $id)
    {
        $conversation = AbbyConversation::where('user_id', $request->user()->id)
            ->where('id', $id)
            ->firstOrFail();

        $conversation->messages()->delete();
        $conversation->delete();

        return ApiResponse::success(null, 'Conversation deleted');
    }

    public function profile(Request $request)
    {
        return ApiResponse::success(AbbyUserProfile::firstOrNew(['user_id' => $request->user()->id], [
            'research_interests' => [],
            'expertise_domains' => [],
            'interaction_preferences' => [],
            'frequently_used' => [],
        ]));
    }

    public function updateProfile(Request $request)
    {
        $values = $request->validate([
            'research_interests' => 'sometimes|array|list|max:20',
            'research_interests.*' => 'string|max:100',
            'expertise_domains' => 'sometimes|array|max:20',
            'expertise_domains.*' => 'numeric|between:0,1',
            'interaction_preferences' => 'sometimes|array:verbosity',
            'interaction_preferences.verbosity' => 'sometimes|in:terse,normal,verbose',
        ]);
        foreach (array_keys($values['expertise_domains'] ?? []) as $domain) {
            abort_unless(is_string($domain) && mb_strlen($domain) <= 100, 422, 'Invalid expertise domain.');
        }

        $profile = AbbyUserProfile::updateOrCreate(['user_id' => $request->user()->id], $values);

        return ApiResponse::success($profile->refresh());
    }

    public function resetProfile(Request $request)
    {
        AbbyUserProfile::where('user_id', $request->user()->id)->delete();

        return ApiResponse::success(null, 'Abby preferences reset');
    }

    public function feedback(Request $request)
    {
        $input = $request->validate([
            'message_id' => 'required|integer|min:1',
            'rating' => 'required|in:helpful,not_helpful',
            'categories' => 'sometimes|array|list|max:6',
            'categories.*' => 'distinct|in:inaccurate_recall,wrong_source,missing_context,too_verbose,hallucination,other',
            'comment' => 'nullable|string|max:2000',
        ]);
        $message = AbbyMessage::where('role', 'assistant')
            ->whereHas('conversation', fn ($query) => $query->where('user_id', $request->user()->id))
            ->findOrFail($input['message_id']);
        if (($message->metadata['ai_status'] ?? null) !== 'ok') {
            return ApiResponse::error('Feedback requires an available model response.', 422);
        }
        unset($input['message_id']);
        $message->update(['metadata' => array_merge($message->metadata, ['feedback' => $input])]);

        return ApiResponse::success(null, 'Feedback recorded');
    }

    /** Use only the signed-in user's stored conversation for inference. */
    public function chat(Request $request)
    {
        $input = $request->validate([
            'message' => 'required|string|max:4000',
            'page_context' => 'nullable|string|max:64',
            'conversation_id' => 'nullable|integer|min:1',
            'title' => 'nullable|string|max:255',
        ]);

        $user = $request->user();
        $conversation = isset($input['conversation_id'])
            ? AbbyConversation::where('user_id', $user->id)->findOrFail($input['conversation_id'])
            : AbbyConversation::create([
                'user_id' => $user->id,
                'title' => $input['title'] ?? mb_substr($input['message'], 0, 50),
                'page_context' => $input['page_context'] ?? 'general',
            ]);

        $history = $conversation->messages()
            ->where('created_at', '>=', now()->subDays(max(0, config('services.ai.context_days'))))
            ->whereIn('role', ['user', 'assistant'])
            ->where(function ($query) {
                $query->whereNull('metadata->ai_status')->orWhere('metadata->ai_status', 'ok');
            })
            ->reorder('id', 'desc')->limit(10)->get(['role', 'content'])->reverse()->values()->toArray();

        $profile = AbbyUserProfile::where('user_id', $user->id)->first();
        $payload = [
            'message' => $input['message'],
            'page_context' => $input['page_context'] ?? $conversation->page_context,
            'history' => $history,
            'user_id' => $user->id,
            'user_profile' => [
                'name' => $user->name,
                'roles' => $user->roles->pluck('name')->all(),
            ],
            'conversation_id' => $conversation->id,
        ];
        if ($profile) {
            $payload['user_profile']['research_profile'] = $profile->only(['research_interests', 'expertise_domains', 'interaction_preferences']);
        }

        $result = $this->askAbby($payload);
        $metadata = array_diff_key($result, ['reply' => null]);

        $reply = DB::transaction(function () use ($conversation, $input, $result, $metadata) {
            $conversation->messages()->create([
                'role' => 'user',
                'content' => $input['message'],
                'metadata' => ['ai_status' => $result['ai_status']],
            ]);
            $assistant = $conversation->messages()->create([
                'role' => 'assistant',
                'content' => $result['reply'],
                'metadata' => $metadata,
            ]);
            $conversation->touch();

            return $assistant;
        });

        return response()->json($result + ['conversation_id' => $conversation->id, 'message_id' => $reply->id]);
    }

    /** The conversation remains readable and retryable during a service outage. */
    private function askAbby(array $payload): array
    {
        $unavailable = [
            'reply' => 'Abby is unavailable. Please retry when the AI service is connected.',
            'suggestions' => [],
            'ai_status' => 'degraded',
            'evidence_grade' => null,
            'disclaimer' => 'No model response was produced.',
            'model' => null,
        ];
        $base = rtrim((string) config('services.ai.base_url'), '/');
        if ($base === '') {
            return $unavailable;
        }

        try {
            $response = AiServiceClient::request()->acceptJson()->connectTimeout(3)->timeout(75)
                ->withHeaders(['X-User-Id' => (string) $payload['user_id']])
                ->post($base.'/api/ai/abby/chat', $payload);
        } catch (ConnectionException) {
            return $unavailable;
        }

        $data = $response->json();
        if (! $response->successful() || ! is_array($data)
            || ($data['ai_status'] ?? 'ok') !== 'ok'
            || ! is_string($data['reply'] ?? null) || trim($data['reply']) === '') {
            return $unavailable;
        }

        return [
            'reply' => trim($data['reply']),
            'suggestions' => collect($data['suggestions'] ?? [])->filter(fn ($item) => is_string($item) && trim($item) !== '')->take(3)->values()->all(),
            'ai_status' => 'ok',
            'evidence_grade' => 'llm_advisory',
            'disclaimer' => 'AI-generated research output. Verify independently before use.',
            'model' => is_string($data['routing']['model'] ?? null) ? $data['routing']['model'] : null,
        ];
    }

    /**
     * Generate a title for a conversation from its messages.
     */
    public function generateTitle(Request $request, int $id)
    {
        $conversation = AbbyConversation::where('user_id', $request->user()->id)
            ->where('id', $id)
            ->firstOrFail();

        $firstMessage = $conversation->messages()->where('role', 'user')->first();
        if ($firstMessage) {
            $conversation->update([
                'title' => mb_substr($firstMessage->content, 0, 80),
            ]);
        }

        return ApiResponse::success($conversation);
    }
}
