<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Models\Clinical\ClinicalPatient;
use App\Services\Genomics\GenomicAnalysisService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class GenomicAnalysisController extends Controller
{
    public function __construct(private readonly GenomicAnalysisService $analysis) {}

    /** First recorded visit to recorded death or last encounter. */
    public function survival(Request $request): JsonResponse
    {
        $input = $request->validate([
            'gene' => ['required', 'string', 'max:64', 'regex:/^[a-z0-9][a-z0-9_.-]*$/i', 'not_regex:/^unknown$/i'],
            'hgvs' => ['nullable', 'string', 'max:255'],
        ]);

        return ApiResponse::success($this->analysis->survival(strtoupper($input['gene']), $input['hgvs'] ?? null));
    }

    /** Descriptive counts by reported gene and medication. No treatment effect is estimated. */
    public function treatmentMatrix(Request $request): JsonResponse
    {
        $input = $request->validate([
            'genes' => ['required', 'array', 'min:1', 'max:20'],
            'genes.*' => ['required', 'string', 'max:64', 'regex:/^[a-z0-9][a-z0-9_.-]*$/i', 'not_regex:/^unknown$/i'],
        ]);

        return ApiResponse::success($this->analysis->treatmentMatrix(array_unique(array_map('strtoupper', $input['genes']))));
    }

    /** Variant counts and the percentage of people with a record for a given gene. */
    public function characterization(): JsonResponse
    {
        return ApiResponse::success($this->analysis->characterization());
    }

    /** Other patients sharing any recorded gene form the comparison group. */
    public function tumorBoard(int $patient): JsonResponse
    {
        return ApiResponse::success($this->analysis->panel(ClinicalPatient::findOrFail($patient)));
    }
}
