<?php

namespace App\Services\Imaging;

use App\Models\Clinical\ImagingMeasurement;
use App\Models\Clinical\ImagingSeries;
use App\Models\Clinical\ImagingStudy;
use App\Services\AiServiceClient;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Measurement read/create/update/delete, patient measurement listings,
 * trends, and AI volumetric extraction. Returns arrays/collections or result
 * tuples; the controller maps these onto ApiResponse and owns validation.
 */
class ImagingMeasurementService
{
    public function __construct(private readonly ImagingFormatter $formatter) {}

    public function studyMeasurements(ImagingStudy $study): Collection
    {
        return $study->imagingMeasurements()
            ->with('imagingStudy')
            ->orderBy('measured_at', 'desc')
            ->get()
            ->map(fn (ImagingMeasurement $m) => $this->formatter->formatMeasurement($m));
    }

    /**
     * Create a measurement on a study from the validated /studies/{id}/measurements payload.
     *
     * @return array{ok: bool, status?: int, message?: string, data?: array}
     */
    public function createStudyMeasurement(ImagingStudy $study, array $validated): array
    {
        $seriesId = $validated['series_id'] ?? null;
        if ($seriesId !== null) {
            $series = ImagingSeries::where('id', $seriesId)
                ->where('imaging_study_id', $study->id)
                ->first();

            if (! $series) {
                return ['ok' => false, 'status' => 422, 'message' => 'Series not found for this study'];
            }
        }

        $algorithmName = $validated['algorithm_name'] ?? null;

        $measurement = ImagingMeasurement::create([
            'imaging_study_id' => $study->id,
            'imaging_series_id' => $seriesId,
            'measurement_type' => $validated['measurement_type'],
            'measurement_name' => $validated['measurement_name'] ?? $validated['measurement_type'],
            'target_lesion' => $validated['is_target_lesion'] ?? false,
            'target_lesion_number' => $validated['target_lesion_number'] ?? null,
            'value_numeric' => $validated['value_as_number'],
            'unit' => $validated['unit'],
            'body_site' => $validated['body_site'] ?? null,
            'laterality' => $validated['laterality'] ?? null,
            'measured_by' => $algorithmName,
            'algorithm_name' => $algorithmName,
            'confidence' => $validated['confidence'] ?? null,
            'measured_at' => $validated['measured_at'] ?? now(),
            'source' => $algorithmName !== null ? 'computed' : 'clinician',
            'source_id' => $seriesId,
            'source_type' => $seriesId ? 'series' : 'manual',
        ]);

        return ['ok' => true, 'data' => $this->formatter->formatMeasurement($measurement->load('imagingStudy'))];
    }

    /**
     * Apply a partial update to a measurement from the validated payload.
     *
     * @return array{ok: bool, status?: int, message?: string, data?: array}
     */
    public function updateMeasurement(ImagingMeasurement $measurement, array $validated): array
    {
        $updates = [];

        if (array_key_exists('measurement_type', $validated)) {
            $updates['measurement_type'] = $validated['measurement_type'];
        }
        if (array_key_exists('measurement_name', $validated)) {
            $updates['measurement_name'] = $validated['measurement_name'];
        }
        if (array_key_exists('value_as_number', $validated)) {
            $updates['value_numeric'] = $validated['value_as_number'];
        } elseif (array_key_exists('value_numeric', $validated)) {
            $updates['value_numeric'] = $validated['value_numeric'];
        }
        if (array_key_exists('unit', $validated)) {
            $updates['unit'] = $validated['unit'];
        }
        if (array_key_exists('body_site', $validated)) {
            $updates['body_site'] = $validated['body_site'];
        }
        if (array_key_exists('laterality', $validated)) {
            $updates['laterality'] = $validated['laterality'];
        }
        if (array_key_exists('series_id', $validated)) {
            $seriesId = $validated['series_id'];
            if ($seriesId !== null) {
                $series = ImagingSeries::where('id', $seriesId)
                    ->where('imaging_study_id', $measurement->imaging_study_id)
                    ->first();

                if (! $series) {
                    return ['ok' => false, 'status' => 422, 'message' => 'Series not found for this study'];
                }
            }
            $updates['imaging_series_id'] = $seriesId;
            $updates['source_id'] = $seriesId;
            $updates['source_type'] = $seriesId ? 'series' : 'manual';
        }
        if (array_key_exists('is_target_lesion', $validated)) {
            $updates['target_lesion'] = $validated['is_target_lesion'];
        } elseif (array_key_exists('target_lesion', $validated)) {
            $updates['target_lesion'] = $validated['target_lesion'];
        }
        if (array_key_exists('target_lesion_number', $validated)) {
            $updates['target_lesion_number'] = $validated['target_lesion_number'];
        }
        if (array_key_exists('measured_by', $validated)) {
            $updates['measured_by'] = $validated['measured_by'];
        }
        if (array_key_exists('algorithm_name', $validated)) {
            $updates['algorithm_name'] = $validated['algorithm_name'];
            $updates['measured_by'] = $validated['algorithm_name'];
        }
        if (array_key_exists('confidence', $validated)) {
            $updates['confidence'] = $validated['confidence'];
        }
        if (array_key_exists('measured_at', $validated)) {
            $updates['measured_at'] = $validated['measured_at'];
        }

        if (! empty($updates)) {
            $measurement->update($updates);
            $measurement->refresh();
        }

        return ['ok' => true, 'data' => $this->formatter->formatMeasurement($measurement->load('imagingStudy'))];
    }

    public function patientMeasurements(int $personId, Request $request): Collection
    {
        $studyIds = ImagingStudy::where('patient_id', $personId)->pluck('id');

        $query = ImagingMeasurement::whereIn('imaging_study_id', $studyIds)
            ->with('imagingStudy')
            ->orderBy('measured_at', 'desc');

        if ($request->filled('measurement_type')) {
            $query->where('measurement_type', $request->input('measurement_type'));
        }

        if ($request->filled('body_site')) {
            $filteredStudyIds = ImagingStudy::where('patient_id', $personId)
                ->where('body_part', $request->input('body_site'))
                ->pluck('id');
            $query->where(function ($q) use ($request, $filteredStudyIds) {
                $q->where('body_site', $request->input('body_site'))
                    ->orWhereIn('imaging_study_id', $filteredStudyIds);
            });
        }

        return $query->get()->map(fn (ImagingMeasurement $m) => $this->formatter->formatMeasurement($m));
    }

    public function measurementTrends(int $personId, string $measurementType, Request $request): Collection
    {
        $studyIds = ImagingStudy::where('patient_id', $personId)->pluck('id');

        $query = ImagingMeasurement::whereIn('imaging_study_id', $studyIds)
            ->where('measurement_type', $measurementType)
            ->orderBy('measured_at', 'asc');

        if ($request->filled('body_site')) {
            $filteredStudyIds = ImagingStudy::where('patient_id', $personId)
                ->where('body_part', $request->input('body_site'))
                ->pluck('id');
            $query->where(function ($q) use ($request, $filteredStudyIds) {
                $q->where('body_site', $request->input('body_site'))
                    ->orWhereIn('imaging_study_id', $filteredStudyIds);
            });
        }

        $measurements = $query->with('imagingStudy')->get();

        return $measurements->map(fn (ImagingMeasurement $m) => [
            'measurement_id' => $m->id,
            'study_id' => $m->imaging_study_id,
            'date' => $m->imagingStudy?->study_date?->toDateString() ?? $m->measured_at?->toDateString(),
            'study_date' => $m->imagingStudy?->study_date?->toDateString(),
            'measurement_type' => $m->measurement_type,
            'measurement_name' => $m->measurement_name ?: $m->measurement_type,
            'value_numeric' => (float) $m->value_numeric,
            'value' => (float) $m->value_numeric,
            'unit' => $m->unit,
            'body_site' => $m->body_site ?: $m->imagingStudy?->body_part,
            'is_target_lesion' => $m->target_lesion,
            'measured_at' => $m->measured_at?->toISOString(),
        ])->values();
    }

    /**
     * Store unit-normalized values based only on existing measurements.
     *
     * @return array{ok: bool, status?: int, message?: string, extra?: array, data?: array, detail?: string}
     */
    public function aiExtractMeasurements(ImagingStudy $study, string $measurementType): array
    {
        $aiBaseUrl = rtrim((string) config('services.ai.base_url', 'http://localhost:8100'), '/');

        try {
            $response = AiServiceClient::request()->timeout(120)
                ->acceptJson()
                ->post($aiBaseUrl.'/api/ai/imaging/volume', [
                    'study_id' => $study->id,
                    'measurement_type' => $measurementType,
                ]);

            if ($response->status() === 422) {
                $ambiguous = str_starts_with((string) $response->json('detail'), 'No values reported.');

                return ['ok' => false, 'status' => 422, 'message' => $ambiguous
                    ? 'The measurements differ by lesion, organ or date. Review the original records.'
                    : 'No compatible recorded measurements are available for this study.'];
            }
            if (! $response->successful()) {
                return ['ok' => false, 'status' => 503, 'message' => 'Measurement extraction is unavailable.'];
            }

            $payload = $response->json();
            if (! is_array($payload)
                || ($payload['study_id'] ?? null) !== $study->id
                || ($payload['measurement_type'] ?? null) !== $measurementType
                || ($payload['data_source'] ?? null) !== 'computed_from_measurements'
                || ($payload['verified'] ?? null) !== false
                || ! is_int($payload['measurement_count'] ?? null)) {
                return ['ok' => false, 'status' => 502, 'message' => 'Measurement extraction returned invalid provenance.'];
            }

            $fields = [
                'volume_cm3' => [$measurementType, $measurementType === 'organ_volume' ? 'Organ volume' : 'Tumor volume', 'cm3', 'volume'],
            ];
            if ($measurementType === 'tumor_volume') {
                $fields['longest_diameter_mm'] = ['longest_diameter', 'Longest diameter', 'mm', 'longest-diameter'];
                $fields['perpendicular_diameter_mm'] = ['perpendicular_diameter', 'Perpendicular diameter', 'mm', 'perpendicular-diameter'];
            }
            $available = array_filter($fields, fn ($key) => isset($payload[$key]), ARRAY_FILTER_USE_KEY);
            if ($available === []) {
                return ['ok' => false, 'status' => 422, 'message' => 'No measurements were extracted for this study.'];
            }
            if (count($available) !== $payload['measurement_count']) {
                return ['ok' => false, 'status' => 502, 'message' => 'Inconsistent measurement count.'];
            }
            foreach (array_keys($available) as $key) {
                $value = $payload[$key];
                if ((! is_int($value) && ! is_float($value)) || ! is_finite($value) || $value < 0) {
                    return ['ok' => false, 'status' => 502, 'message' => 'Measurement extraction returned an invalid value.'];
                }
            }

            if (validator($payload, [
                'source_date' => 'nullable|date_format:Y-m-d',
                'source_target' => 'nullable|integer|min:1|max:2147483647',
                'source_site' => 'nullable|string|max:255',
                'source_side' => 'nullable|string|max:30',
            ])->fails()) {
                return ['ok' => false, 'status' => 502, 'message' => 'The source of these measurements could not be verified.'];
            }
            $measurements = DB::transaction(function () use ($available, $study, $measurementType, $payload) {
                ImagingStudy::whereKey($study->id)->lockForUpdate()->firstOrFail();

                return collect($available)->map(function (array $definition, string $key) use ($study, $measurementType, $payload) {
                    [$type, $name, $unit, $identifier] = $definition;

                    return ImagingMeasurement::updateOrCreate([
                        'imaging_study_id' => $study->id,
                        'source_type' => 'ai_extraction',
                        'source_id' => "ai-{$identifier}:{$study->id}:{$measurementType}",
                    ], [
                        'measurement_type' => $type,
                        'measurement_name' => $name,
                        // A normalized copy is never a newly observed target.
                        'target_lesion' => false,
                        'target_lesion_number' => $payload['source_target'] ?? null,
                        'laterality' => $payload['source_side'] ?? null,
                        'value_numeric' => $payload[$key],
                        'unit' => $unit,
                        'body_site' => $payload['source_site'] ?? $study->body_part,
                        'measured_by' => 'aurora-ai',
                        'algorithm_name' => 'aurora-measurement-normalization',
                        'confidence' => null,
                        'measured_at' => $payload['source_date'] ?? null,
                        'source' => 'computed',
                    ]);
                });
            });

            $measurementPayloads = $measurements
                ->map(fn (ImagingMeasurement $measurement) => $this->formatter->formatMeasurement($measurement->load('imagingStudy')))
                ->values();

            return ['ok' => true, 'data' => [
                'extracted' => $measurementPayloads->count(),
                'measurement_types' => $measurementPayloads->pluck('measurement_type')->unique()->values(),
                'measurements' => $measurementPayloads,
                'requires_review' => true,
                'data_source' => 'computed_from_measurements',
                'verified' => false,
            ]];
        } catch (ConnectionException) {
            return ['ok' => false, 'status' => 503, 'message' => 'Measurement extraction is unavailable.'];
        } catch (\Throwable $e) {
            report($e);

            return ['ok' => false, 'status' => 502, 'message' => 'Unable to save extracted measurements.'];
        }
    }

    /**
     * Legacy patient-scoped measurement create (/patients/{patient}/imaging/{study}/measurements).
     *
     * @return array{ok: bool, status?: int, message?: string, data?: array}
     */
    public function storeLegacyMeasurement(ImagingStudy $studyModel, array $validated): array
    {
        $seriesId = $validated['series_id'] ?? null;
        if ($seriesId !== null) {
            $series = ImagingSeries::where('id', $seriesId)
                ->where('imaging_study_id', $studyModel->id)
                ->first();

            if (! $series) {
                return ['ok' => false, 'status' => 422, 'message' => 'Series not found for this study'];
            }
        }

        $algorithmName = $validated['algorithm_name'] ?? $validated['measured_by'] ?? null;
        $value = $validated['value_as_number'] ?? $validated['value_numeric'];

        // Legacy patient-scoped endpoint can carry an algorithm name for
        // tool-produced values; treat those as computed, otherwise clinician.
        $source = $algorithmName !== null ? 'computed' : 'clinician';

        $measurement = ImagingMeasurement::create([
            'imaging_study_id' => $studyModel->id,
            'imaging_series_id' => $seriesId,
            'measurement_type' => $validated['measurement_type'],
            'measurement_name' => $validated['measurement_name'] ?? $validated['measurement_type'],
            'target_lesion' => $validated['is_target_lesion'] ?? $validated['target_lesion'] ?? false,
            'target_lesion_number' => $validated['target_lesion_number'] ?? null,
            'value_numeric' => $value,
            'unit' => $validated['unit'],
            'body_site' => $validated['body_site'] ?? null,
            'laterality' => $validated['laterality'] ?? null,
            'measured_by' => $algorithmName,
            'algorithm_name' => $algorithmName,
            'confidence' => $validated['confidence'] ?? null,
            'measured_at' => $validated['measured_at'] ?? now(),
            'source' => $source,
            'source_id' => $seriesId,
            'source_type' => $seriesId ? 'series' : 'manual',
        ]);

        return ['ok' => true, 'data' => $this->formatter->formatMeasurement($measurement->load('imagingStudy'))];
    }
}
