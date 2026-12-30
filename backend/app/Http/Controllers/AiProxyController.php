<?php

namespace App\Http\Controllers;

use App\Models\ClinicalCase;
use App\Services\AiServiceClient;
use App\Services\Genomics\RecordedSignificance;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Proxies requests from the frontend to the AI (FastAPI) service.
 *
 * The frontend calls /api/ai/* which Laravel forwards to the FastAPI
 * service running on the configured AI_SERVICE_URL.
 */
class AiProxyController extends Controller
{
    /**
     * Proxy a POST request to the AI service.
     */
    public function proxy(Request $request, string $path)
    {
        // Fingerprint calculations have their own Laravel permissions and
        // validation. Internal vectors are never part of a browser response.
        if (str_starts_with($path, 'fingerprint/')) {
            abort(404);
        }
        if ($path === 'decision-support/genomic-briefing') {
            if (! AiServiceClient::modelConnected()) {
                return response()->json(['message' => 'Model-generated briefings are disabled in the synthetic beta.'], 403);
            }
            $validated = $request->validate([
                'patient_id' => 'required|integer|exists:clinical.patients,id',
                'total_variant_count' => 'required|integer|min:0',
                'variants' => 'present|array|list|max:100',
                'variants.*.classification' => ['required', 'string', Rule::in(RecordedSignificance::PATHOGENIC)],
            ]);
            $summary = RecordedSignificance::forPatient($request->integer('patient_id'), fn ($row) => $row->id);
            if ($summary['pathogenic_truncated'] || $summary['total_variant_count'] !== (int) $validated['total_variant_count']
                || $summary['pathogenic_count'] !== count($validated['variants'])) {
                return response()->json(['message' => 'The variant selection is incomplete or has changed. Review the full table.'], 422);
            }
        }
        if (! AiServiceClient::modelConnected() && $path === 'abby/draft-decision') {
            return response()->json(['message' => 'AI drafting is disabled for the synthetic beta.'], 403);
        }
        if (in_array($path, ['copilot/case-brief', 'copilot/summarize', 'abby/draft-decision'], true)
            && ($request->has('case_id') || $path !== 'copilot/summarize')) {
            $request->validate(['case_id' => 'required|integer|min:1']);
            $case = ClinicalCase::findOrFail($request->integer('case_id'));
            Gate::authorize('view', $case);
            if ($path === 'abby/draft-decision') {
                $request->merge(['patient_id' => $case->patient_id, 'clinical_question' => $case->clinical_question]);
            }
        }
        $aiBaseUrl = config('services.ai.base_url', 'http://localhost:8100');
        $url = rtrim($aiBaseUrl, '/').'/api/ai/'.ltrim($path, '/');

        try {
            $response = AiServiceClient::request()->timeout(120)
                ->withHeaders([
                    'Content-Type' => 'application/json',
                    'X-User-Id' => (string) $request->user()?->id,
                    'X-User-Roles' => implode(',', $request->user()?->roles?->pluck('name')->toArray() ?? []),
                ])
                ->post($url, $request->all());

            return response()->json(
                $response->json(),
                $response->status()
            );
        } catch (ConnectionException $e) {
            return response()->json([
                'error' => 'AI service unavailable',
                'message' => 'The AI service is not responding. Please try again later.',
            ], 503);
        } catch (\Exception $e) {
            return response()->json([
                'error' => 'AI service error',
                'message' => 'An error occurred while communicating with the AI service.',
            ], 500);
        }
    }

    /**
     * Proxy a GET request to the AI service.
     */
    public function proxyGet(Request $request, string $path)
    {
        $aiBaseUrl = config('services.ai.base_url', 'http://localhost:8100');
        $url = rtrim($aiBaseUrl, '/').'/api/ai/'.ltrim($path, '/');

        try {
            $response = AiServiceClient::request()->timeout(30)
                ->withHeaders([
                    'X-User-Id' => (string) $request->user()?->id,
                ])
                ->get($url, $request->query());

            return response()->json(
                $response->json(),
                $response->status()
            );
        } catch (\Exception $e) {
            return response()->json([
                'error' => 'AI service unavailable',
            ], 503);
        }
    }
}
