<?php

namespace App\Http\Controllers;

use App\Http\Helpers\ApiResponse;
use App\Models\Clinical\ClinicalPatient;
use App\Services\PatientEventService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PatientEventController extends Controller
{
    public function __construct(
        private readonly PatientEventService $events,
    ) {}

    /**
     * GET /api/patients/{patient}/events
     *
     * Returns the newest events of one domain first and events without a date last.
     */
    public function index(Request $request, int $patient): JsonResponse
    {
        $request->validate([
            // The kind of event to list. Example: measurement
            'domain' => 'required|string|in:condition,medication,procedure,measurement,observation,visit',
            // Events per page, 300 by default. Example: 300
            'limit' => 'sometimes|integer|min:1|max:500',
            // The next_cursor of the previous page. Omit it for the first page. No-example
            'cursor' => 'sometimes|required|string|max:2000',
        ]);

        $model = ClinicalPatient::find($patient);

        if (! $model) {
            return ApiResponse::error('Patient not found', 404);
        }

        $page = $this->events->page(
            (string) $model->id,
            $request->string('domain')->toString(),
            $request->integer('limit', 300),
            $request->has('cursor') ? $request->string('cursor')->toString() : null,
        );

        return ApiResponse::success($page['data'], 'Patient events retrieved', meta: $page['meta']);
    }

    /**
     * GET /api/patients/{patient}/events.csv
     *
     * Downloads every event of one domain, or of all domains.
     */
    public function export(Request $request, int $patient): StreamedResponse|JsonResponse
    {
        $request->validate([
            // The kind of event to export, or all. Example: all
            'domain' => 'sometimes|required|string|in:all,condition,medication,procedure,measurement,observation,visit',
        ]);

        $model = ClinicalPatient::find($patient);

        if (! $model) {
            return ApiResponse::error('Patient not found', 404);
        }

        $domain = $request->string('domain', 'all')->toString();
        // Reads the events before the response starts, so a failure is an error and not a short file.
        $rows = $this->events->export((string) $model->id, $domain === 'all' ? null : $domain);

        return response()->streamDownload(function () use ($rows): void {
            $output = fopen('php://output', 'wb');
            fputcsv($output, PatientEventService::CSV_HEADER, escape: '');
            foreach ($rows as $row) {
                fputcsv($output, $row, escape: '');
            }
            fclose($output);
        }, "patient-{$model->id}-{$domain}.csv", [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Cache-Control' => 'no-store, private',
        ]);
    }
}
