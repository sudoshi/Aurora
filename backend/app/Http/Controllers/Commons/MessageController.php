<?php

namespace App\Http\Controllers\Commons;

use App\Events\Commons\MessageSent;
use App\Events\Commons\MessageUpdated;
use App\Events\Commons\NotificationSent;
use App\Http\Controllers\Controller;
use App\Models\Commons\Channel;
use App\Models\Commons\Message;
use App\Models\Commons\Notification;
use App\Models\Commons\ObjectReference;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class MessageController extends Controller
{
    use AuthorizesRequests;

    public function index(Request $request, string $slug): JsonResponse
    {
        $channel = Channel::where('slug', $slug)->firstOrFail();
        $this->authorize('view', $channel);

        $query = Message::where('channel_id', $channel->id)
            ->whereNull('deleted_at')
            ->whereNull('parent_id')
            ->with(['user:id,name', 'objectReferences', 'attachments', 'reactions.user:id,name'])
            ->withCount(['replies' => fn ($q) => $q->whereNull('deleted_at')])
            ->withMax(['replies' => fn ($q) => $q->whereNull('deleted_at')], 'created_at')
            ->orderByDesc('id');

        if ($request->has('before')) {
            $query->where('id', '<', (int) $request->input('before'));
        }

        $limit = min((int) $request->input('limit', 50), 100);
        $messages = $query->limit($limit)->get();

        // Rename the withMax column for cleaner JSON
        $messages->each(function ($msg) use ($request) {
            $summary = $msg->reactionSummary($request->user()->id);
            $msg->unsetRelation('reactions')->setAttribute('reactions', (object) $summary);
            $msg->setAttribute('reply_count', $msg->replies_count);
            $msg->setAttribute('latest_reply_at', $msg->getAttribute('replies_max_created_at'));
            unset($msg->replies_max_created_at);
        });

        return response()->json(['data' => $messages]);
    }

    public function store(Request $request, string $slug): JsonResponse
    {
        $channel = Channel::where('slug', $slug)->firstOrFail();
        $this->authorize('view', $channel);

        $validated = $request->validate([
            'body' => 'required|string|max:10000',
            'parent_id' => 'nullable|integer|exists:commons_messages,id',
            'references' => 'nullable|array',
            'references.*.type' => 'required_with:references|string',
            'references.*.id' => 'required_with:references|integer',
            'references.*.name' => 'required_with:references|string',
        ]);

        $depth = 0;
        if (! empty($validated['parent_id'])) {
            $parent = $channel->messages()->whereNull('deleted_at')->findOrFail($validated['parent_id']);
            $depth = min($parent->depth + 1, 2);
        }

        $message = Message::create([
            'channel_id' => $channel->id,
            'user_id' => $request->user()->id,
            'parent_id' => $validated['parent_id'] ?? null,
            'depth' => $depth,
            'body' => $validated['body'],
        ]);

        // Save object references if provided
        $refs = $request->input('references', []);
        if (is_array($refs)) {
            foreach ($refs as $ref) {
                if (isset($ref['type'], $ref['id'], $ref['name'])) {
                    ObjectReference::create([
                        'message_id' => $message->id,
                        'referenceable_type' => $ref['type'],
                        'referenceable_id' => (int) $ref['id'],
                        'display_name' => $ref['name'],
                    ]);
                }
            }
        }

        // Reload database defaults before the first broadcast. Otherwise the
        // receiving client sees an absent deleted_at instead of an active row.
        $message->refresh()->load(['user:id,name', 'objectReferences', 'attachments']);
        $message->setAttribute('reply_count', 0);
        $message->setAttribute('replies_count', 0);
        $message->setAttribute('latest_reply_at', null);
        $message->setAttribute('reactions', (object) []);

        broadcast(new MessageSent($message))->toOthers();

        // Notify the parent author when someone replies to their message.
        if ($message->parent_id) {
            $parent ??= Message::find($message->parent_id);
            if ($parent && $parent->user_id !== $message->user_id) {
                $notification = Notification::create([
                    'user_id' => $parent->user_id,
                    'type' => 'thread_reply',
                    'title' => 'New reply to your message',
                    'body' => Str::limit($message->body, 140),
                    'channel_id' => $channel->id,
                    'message_id' => $message->id,
                    'actor_id' => $message->user_id,
                ]);

                broadcast(new NotificationSent($notification));
            }
        }

        return response()->json(['data' => $message], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $message = Message::findOrFail($id);

        if ($message->user_id !== $request->user()->id) {
            abort(403, 'You can only edit your own messages.');
        }

        $validated = $request->validate([
            'body' => 'required|string|max:10000',
        ]);

        $message->update([
            'body' => $validated['body'],
            'is_edited' => true,
            'edited_at' => now(),
        ]);

        broadcast(new MessageUpdated($message, 'updated'))->toOthers();

        return response()->json(['data' => $message]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $message = Message::findOrFail($id);

        if ($message->user_id !== $request->user()->id) {
            abort(403, 'You can only delete your own messages.');
        }

        $message->update(['deleted_at' => now()]);

        broadcast(new MessageUpdated($message, 'deleted'))->toOthers();

        return response()->json(['data' => $message]);
    }

    public function replies(Request $request, string $slug, int $messageId): JsonResponse
    {
        $channel = Channel::where('slug', $slug)->firstOrFail();
        $this->authorize('view', $channel);

        $request->validate([
            'before_id' => 'sometimes|integer|min:1',
            'per_page' => 'sometimes|integer|between:1,100',
        ]);
        $parent = $channel->messages()->whereNull('deleted_at')->findOrFail($messageId);

        // Keep the descendant lookup in SQL. A large thread must not load all
        // child IDs into PHP before it can return a single page.
        $childIds = Message::where('channel_id', $channel->id)
            ->where('parent_id', $parent->id)
            ->select('id');
        $limit = $request->integer('per_page', 100);
        $page = Message::where('channel_id', $channel->id)
            ->whereNull('deleted_at')
            ->when($request->filled('before_id'), fn ($q) => $q->where('id', '<', $request->integer('before_id')))
            ->where(function ($q) use ($parent, $childIds) {
                $q->where('parent_id', $parent->id)
                    ->orWhereIn('parent_id', $childIds);
            })
            ->with(['user:id,name', 'objectReferences', 'attachments', 'reactions.user:id,name'])
            ->orderByDesc('id')
            ->limit($limit + 1)
            ->get();
        $hasMore = $page->count() > $limit;
        $replies = $page->take($limit)->reverse()->values();
        $replies->each(function ($reply) use ($request) {
            $summary = $reply->reactionSummary($request->user()->id);
            $reply->unsetRelation('reactions')->setAttribute('reactions', (object) $summary);
        });

        return response()->json([
            'data' => $replies,
            'meta' => [
                'has_more' => $hasMore,
                'next_before_id' => $hasMore ? $replies->first()->id : null,
            ],
        ]);
    }

    public function search(Request $request): JsonResponse
    {
        $request->validate([
            'q' => 'required|string|min:2|max:200',
            'channel' => 'nullable|string',
        ]);

        $query = Message::whereNull('deleted_at')
            ->whereNull('parent_id')
            ->whereHas('channel', fn ($query) => $query->visibleTo($request->user()))
            ->whereRaw("to_tsvector('english', body) @@ plainto_tsquery('english', ?)", [$request->input('q')])
            ->with(['user:id,name', 'channel:id,slug,name'])
            ->orderByDesc('created_at')
            ->limit(50);

        if ($request->filled('channel')) {
            $channel = Channel::where('slug', $request->input('channel'))->first();
            if ($channel) {
                $query->where('channel_id', $channel->id);
            }
        }

        $messages = $query->get();

        return response()->json(['data' => $messages]);
    }
}
