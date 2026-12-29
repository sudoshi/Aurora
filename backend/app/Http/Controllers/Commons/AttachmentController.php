<?php

namespace App\Http\Controllers\Commons;

use App\Events\Commons\MessageUpdated;
use App\Http\Controllers\Controller;
use App\Models\Commons\Attachment;
use App\Models\Commons\Channel;
use App\Models\Commons\Message;
use Illuminate\Broadcasting\BroadcastException;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AttachmentController extends Controller
{
    use AuthorizesRequests;

    /** Private disk: attachments are only served through the authorized download route. */
    private const DISK = 'local';

    private const ALLOWED_MIMES = [
        'image/jpeg', 'image/png', 'image/gif', 'image/webp',
        'application/pdf',
        'text/plain', 'text/csv',
        'application/json',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];

    public function store(Request $request, string $slug): JsonResponse
    {
        $channel = Channel::where('slug', $slug)->firstOrFail();
        $this->authorize('view', $channel);

        $request->validate([
            'file' => 'required|file|max:10240', // 10 MB
            'message_id' => 'required|integer|exists:commons_messages,id',
        ]);

        $message = Message::where('id', $request->input('message_id'))
            ->where('channel_id', $channel->id)
            ->whereNull('deleted_at')
            ->firstOrFail();
        abort_unless($message->user_id === $request->user()->id, 403, 'Attach files to your own message.');

        $file = $request->file('file');

        if (! in_array($file->getMimeType(), self::ALLOWED_MIMES, true)) {
            return response()->json(['message' => 'File type not allowed.'], 422);
        }

        $path = $file->store("commons/{$channel->id}", self::DISK);
        if ($path === false) {
            return response()->json(['message' => 'Could not store the attachment. Please retry.'], 503);
        }

        try {
            $attachment = Attachment::create([
                'message_id' => $message->id,
                'user_id' => $request->user()->id,
                'original_name' => $file->getClientOriginalName(),
                'stored_path' => $path,
                'mime_type' => $file->getMimeType(),
                'size_bytes' => $file->getSize(),
            ]);
        } catch (\Throwable $e) {
            Storage::disk(self::DISK)->delete($path);
            throw $e;
        }
        $this->publishFileList($message->id);

        return response()->json(['data' => $attachment], 201);
    }

    public function download(int $id): StreamedResponse
    {
        $attachment = Attachment::with('message.channel')->findOrFail($id);
        $this->authorize('view', $attachment->message->channel);
        abort_if($attachment->message->deleted_at !== null, 404);

        return Storage::disk($this->diskFor($attachment))->download(
            $attachment->stored_path,
            $attachment->original_name,
        );
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $attachment = Attachment::with('message.channel')->findOrFail($id);
        $this->authorize('view', $attachment->message->channel);

        // Only the uploader can delete
        if ($attachment->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        Storage::disk($this->diskFor($attachment))->delete($attachment->stored_path);
        $attachment->delete();
        $this->publishFileList($attachment->message_id);

        return response()->json(['data' => null]);
    }

    /** The original message is already visible when the file upload completes. */
    private function publishFileList(int $messageId): void
    {
        $update = Message::query()->whereNull('deleted_at')
            ->with('attachments:id,message_id,user_id,original_name,mime_type,size_bytes,created_at')
            ->find($messageId, ['id', 'channel_id', 'parent_id']);
        if ($update === null) {
            return;
        }

        try {
            broadcast(new MessageUpdated($update))->toOthers();
        } catch (BroadcastException) {
            // The write succeeded. Reconnect and polling fetch the persisted list.
            logger()->warning('Attachment saved but live message delivery is unavailable.');
        }
    }

    /** Files uploaded before the move to private storage remain on the public disk. */
    private function diskFor(Attachment $attachment): string
    {
        return Storage::disk(self::DISK)->exists($attachment->stored_path) ? self::DISK : 'public';
    }
}
