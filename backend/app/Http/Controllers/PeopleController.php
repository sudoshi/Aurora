<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PeopleController extends Controller
{
    /**
     * Find active colleagues by name, to message, invite or add them.
     *
     * Returns names only; contact and sign-in details stay in administration.
     *
     * @queryParam q string required Part of a display name (2 to 80 characters).
     */
    public function index(Request $request): JsonResponse
    {
        $input = $request->validate(['q' => 'required|string|min:2|max:80']);
        $term = '%'.addcslashes($input['q'], '\\%_').'%';

        return ApiResponse::success(User::query()
            ->where('is_active', true)
            ->where('id', '<>', $request->user()->id)
            ->where('name', 'ilike', $term)
            ->orderBy('name')->orderBy('id')->limit(15)
            ->get(['id', 'name']));
    }
}
