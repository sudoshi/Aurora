<?php

namespace App\Http\Controllers\Commons;

use App\Http\Controllers\Controller;
use App\Models\Clinical\ClinicalPatient;
use App\Models\ClinicalCase;
use App\Models\Commons\ObjectReference;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ObjectReferenceController extends Controller
{
    private const PER_TYPE = 8;

    /**
     * Search the cases and patients a message can link to.
     */
    public function search(Request $request): JsonResponse
    {
        $request->validate([
            'q' => 'required|string|min:2|max:100',
            'type' => 'sometimes|string|in:case,patient',
        ]);

        $type = $request->input('type');
        $term = '%'.addcslashes((string) $request->input('q'), '\\%_').'%';

        $cases = $type !== null && $type !== 'case' ? collect() : ClinicalCase::accessibleTo($request->user())
            ->where('title', 'ilike', $term)->orderByDesc('updated_at')->limit(self::PER_TYPE)->get(['id', 'title', 'status', 'clinical_question'])
            ->map(fn (ClinicalCase $case) => ['type' => 'case', 'id' => $case->id, 'name' => $case->title, 'description' => $case->clinical_question, 'status' => $case->status]);
        $patients = $type !== null && $type !== 'patient' ? collect() : ClinicalPatient::rosterVisible()
            ->where(fn ($q) => $q->whereRaw("concat_ws(' ', first_name, last_name) ilike ?", [$term])->orWhere('mrn', 'ilike', $term))
            ->orderBy('last_name')->orderBy('id')->limit(self::PER_TYPE)->get(['id', 'first_name', 'last_name', 'mrn'])
            ->map(fn (ClinicalPatient $patient) => [
                'type' => 'patient', 'id' => $patient->id,
                'name' => trim($patient->first_name.' '.$patient->last_name) ?: $patient->mrn,
                'description' => $patient->mrn,
            ]);

        return response()->json(['data' => $cases->concat($patients)->values()]);
    }

    /**
     * Get all messages that reference a specific object.
     */
    public function discussions(Request $request, string $type, int $id): JsonResponse
    {
        $refs = ObjectReference::where('referenceable_type', $type)
            ->where('referenceable_id', $id)
            ->whereHas('message', fn ($m) => $m
                ->whereNull('deleted_at')
                ->whereHas('channel', fn ($c) => $c->visibleTo($request->user())))
            ->with(['message.user:id,name', 'message.channel:id,slug'])
            ->orderByDesc('created_at')
            ->limit(50)
            ->get();

        $messages = $refs->map(fn (ObjectReference $ref) => [
            'id' => $ref->message->id,
            'body' => $ref->message->body,
            'user' => $ref->message->user,
            'channel' => $ref->message->channel,
            'created_at' => $ref->message->created_at,
        ]);

        return response()->json(['data' => $messages]);
    }
}
