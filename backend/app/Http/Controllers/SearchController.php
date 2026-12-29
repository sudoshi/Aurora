<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Models\Clinical\ClinicalPatient;
use App\Models\ClinicalCase;
use App\Models\Session;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class SearchController extends Controller
{
    /** Search the clinical roster, accessible cases and shared sessions. */
    public function index(Request $request): JsonResponse
    {
        $input = $request->validate([
            'q' => 'required|string|min:2|max:120',
            'limit' => 'nullable|integer|min:1|max:20',
        ]);
        $limit = (int) ($input['limit'] ?? 8);
        $term = '%'.addcslashes($input['q'], '\\%_').'%';

        $patients = ClinicalPatient::rosterVisible()
            ->where(fn ($q) => $q->whereRaw("concat_ws(' ', first_name, last_name) ilike ?", [$term])
                ->orWhere('mrn', 'ilike', $term))
            ->orderBy('last_name')->orderBy('id')->limit($limit)->get(['id', 'first_name', 'last_name'])
            ->map(fn ($p) => [
                'type' => 'patient', 'id' => (string) $p->id,
                'title' => trim($p->first_name.' '.$p->last_name) ?: "Patient #{$p->id}",
                'subtitle' => 'Patient profile', 'url' => "/profiles/{$p->id}",
            ]);
        $cases = ClinicalCase::accessibleTo($request->user())->where('title', 'ilike', $term)
            ->orderByDesc('updated_at')->orderBy('id')->limit($limit)->get(['id', 'title'])
            ->map(fn ($c) => [
                'type' => 'clinical', 'id' => (string) $c->id, 'title' => $c->title,
                'subtitle' => 'Clinical case', 'url' => "/cases/{$c->id}",
            ]);
        $sessions = Session::where('title', 'ilike', $term)
            ->orderByDesc('scheduled_at')->orderBy('id')->limit($limit)->get(['id', 'title'])
            ->map(fn ($s) => [
                'type' => 'session', 'id' => (string) $s->id, 'title' => $s->title,
                'subtitle' => 'Session', 'url' => "/sessions/{$s->id}",
            ]);

        // Interleave result types so a common patient name cannot crowd out a case.
        $results = [];
        for ($i = 0; $i < $limit; $i++) {
            foreach ([$patients, $cases, $sessions] as $items) {
                if (isset($items[$i])) {
                    $results[] = $items[$i];
                }
                if (count($results) === $limit) {
                    break 2;
                }
            }
        }

        return ApiResponse::success(['results' => $results])->header('Cache-Control', 'private, no-store');
    }
}
