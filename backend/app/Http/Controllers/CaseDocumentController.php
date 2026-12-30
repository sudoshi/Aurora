<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Models\CaseDocument;
use App\Models\ClinicalCase;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class CaseDocumentController extends Controller
{
    use AuthorizesRequests;

    /**
     * GET /api/cases/{case}/documents
     * List documents for a case.
     */
    public function index(int $case): JsonResponse
    {
        $clinicalCase = ClinicalCase::find($case);

        if (! $clinicalCase) {
            return ApiResponse::error('Case not found', 404);
        }

        $this->authorize('view', $clinicalCase);

        $documents = CaseDocument::where('case_id', $case)
            ->with('uploader:id,name')
            ->orderBy('created_at', 'desc')
            ->get();

        return ApiResponse::success($documents, 'Documents retrieved');
    }

    /**
     * POST /api/cases/{case}/documents
     * Upload a document to a case.
     */
    public function store(Request $request, int $case): JsonResponse
    {
        $clinicalCase = ClinicalCase::find($case);

        if (! $clinicalCase) {
            return ApiResponse::error('Case not found', 404);
        }

        $this->authorize('view', $clinicalCase);

        $request->validate([
            'file' => 'required|file|max:51200', // 50MB max
            'document_type' => 'required|string|in:pathology_report,radiology,genomic,clinical_note,external,other',
            'description' => 'nullable|string|max:1000',
        ]);

        $file = $request->file('file');
        $path = $file->store('case-documents/'.$case, 'local');

        $document = CaseDocument::create([
            'case_id' => $case,
            'uploaded_by' => $request->user()->id,
            'filename' => $file->getClientOriginalName(),
            'filepath' => $path,
            'mime_type' => $file->getMimeType(),
            'size' => $file->getSize(),
            'document_type' => $request->input('document_type'),
            'description' => $request->input('description'),
        ]);

        return ApiResponse::success(
            $document->load('uploader:id,name'),
            'Document uploaded',
            201,
        );
    }

    /**
     * GET /api/documents/{document}/download
     * Always an attachment, so an uploaded HTML or SVG file never runs in the app's origin.
     */
    public function download(int $document): StreamedResponse
    {
        $doc = CaseDocument::findOrFail($document);
        $this->authorize('view', ClinicalCase::findOrFail($doc->case_id));

        abort_unless(Storage::disk('local')->exists($doc->filepath), 404, 'The stored file is missing.');

        return Storage::disk('local')->download($doc->filepath, $doc->filename, [
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    /**
     * DELETE /api/documents/{document}
     * Delete a document.
     */
    public function destroy(int $document): JsonResponse
    {
        $doc = CaseDocument::find($document);

        if (! $doc) {
            return ApiResponse::error('Document not found', 404);
        }

        $clinicalCase = ClinicalCase::find($doc->case_id);

        if (! $clinicalCase) {
            return ApiResponse::error('Case not found', 404);
        }

        $this->authorize('view', $clinicalCase);

        // Reading a case does not include removing what a colleague filed.
        if ((int) $doc->uploaded_by !== (int) request()->user()->id
            && ! request()->user()->can('delete', $clinicalCase)) {
            return ApiResponse::error('Only the uploader, the case owner or an administrator can delete this document.', 403);
        }

        // Delete the file from storage
        if (Storage::disk('local')->exists($doc->filepath)) {
            Storage::disk('local')->delete($doc->filepath);
        }

        $doc->delete();

        return ApiResponse::success(null, 'Document deleted');
    }
}
