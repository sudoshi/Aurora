<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Commons\AttachmentController;
use App\Http\Helpers\ApiResponse;
use App\Models\CaseDiscussion;
use App\Models\ClinicalCase;
use App\Models\DiscussionAttachment;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Files attached to a comment in a case discussion. They follow the access rules of the case. */
final class DiscussionAttachmentController extends Controller
{
    use AuthorizesRequests;

    private const DISK = 'local';

    /** Attach a file (10 MB at most) to your own comment. */
    public function store(Request $request, int $discussion): JsonResponse
    {
        $comment = CaseDiscussion::findOrFail($discussion);
        $this->authorize('view', ClinicalCase::findOrFail($comment->case_id));
        if ((int) $comment->user_id !== (int) $request->user()->id) {
            return ApiResponse::error('Attach files to your own comment.', 403);
        }

        $request->validate(['file' => 'required|file|max:10240']);
        $file = $request->file('file');
        if (! in_array($file->getMimeType(), AttachmentController::ALLOWED_MIMES, true)) {
            return ApiResponse::error('File type not allowed.', 422);
        }

        $path = $file->store("case-discussions/{$comment->case_id}", self::DISK);
        if ($path === false) {
            return ApiResponse::error('Could not store the attachment. Please retry.', 503);
        }

        try {
            $attachment = DiscussionAttachment::create([
                'discussion_id' => $comment->id,
                'filename' => $file->getClientOriginalName(),
                'filepath' => $path,
                'mime_type' => $file->getMimeType(),
                'size' => $file->getSize(),
            ]);
        } catch (\Throwable $e) {
            Storage::disk(self::DISK)->delete($path);
            throw $e;
        }

        return ApiResponse::success($attachment, 'File attached', 201);
    }

    /** Always an attachment, so an uploaded file never runs in the app's origin. */
    public function download(int $attachment): StreamedResponse
    {
        $file = DiscussionAttachment::with('discussion')->findOrFail($attachment);
        abort_if($file->discussion === null, 404);
        $this->authorize('view', ClinicalCase::findOrFail($file->discussion->case_id));
        abort_unless(Storage::disk(self::DISK)->exists($file->filepath), 404, 'The stored file is missing.');

        return Storage::disk(self::DISK)->download($file->filepath, $file->filename, [
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }
}
