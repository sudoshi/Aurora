<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Services\RareDisease\HpoService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\ServiceUnavailableHttpException;

class HpoTermController extends Controller
{
    public function __construct(private HpoService $hpo) {}

    public function search(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'q' => 'required|string|min:1|max:100',
            'limit' => 'sometimes|integer|min:1|max:25',
        ]);

        try {
            return ApiResponse::success(
                $this->hpo->search($validated['q'], (int) ($validated['limit'] ?? 10))
            );
        } catch (ServiceUnavailableHttpException $e) {
            return ApiResponse::error($e->getMessage(), 503);
        }
    }
}
