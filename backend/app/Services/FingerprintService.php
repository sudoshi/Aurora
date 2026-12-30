<?php

namespace App\Services;

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\FusionWeightConfig;
use App\Models\Clinical\OutcomeTrajectory;
use App\Models\Clinical\PatientFingerprint;
use App\Models\Clinical\SimilaritySearch;
use DomainException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use UnexpectedValueException;

class FingerprintService
{
    private string $aiBaseUrl;

    public function __construct()
    {
        $this->aiBaseUrl = rtrim(config('services.ai.base_url', 'http://localhost:8100'), '/');
    }

    /**
     * Encode (or re-encode) a patient's fingerprint across all available dimensions.
     */
    public function encodePatient(int $patientId): PatientFingerprint
    {
        $patient = ClinicalPatient::with([
            'genomicVariants', 'conditions', 'medications', 'drugEras',
            'measurements', 'visits',
            'imagingStudies.imagingMeasurements' => fn ($q) => $q->whereRaw("source_type IS DISTINCT FROM 'ai_extraction'"),
            'imagingStudies.segmentations',
        ])->findOrFail($patientId);

        // Gather all responses before writing. A failed provider must not leave
        // a row containing a mix of new and obsolete models or partial vectors.
        $encoded = [
            'genomic' => $this->encodeGenomicDimension($patient),
            'volumetric' => $this->encodeVolumetricDimension($patient),
            'clinical' => $this->encodeClinicalDimension($patient),
        ];
        $versions = array_unique(array_column(array_filter($encoded), 'encoder_version'));
        if ($versions === []) {
            throw new DomainException('No usable fingerprint inputs.');
        }
        if (count($versions) !== 1) {
            throw new UnexpectedValueException('Inconsistent fingerprint encoders.');
        }
        $attributes = ['patient_id' => $patientId, 'encoder_version' => reset($versions)];
        foreach ($encoded as $dimension => $data) {
            $attributes[$dimension.'_available'] = $data !== null;
            $attributes[$dimension.'_vector'] = $data['vector'] ?? null;
            $attributes[$dimension.'_confidence'] = $data['confidence'] ?? null;
            $attributes[$dimension.'_encoded_at'] = $data === null ? null : now();
        }
        PatientFingerprint::upsert([$attributes], ['patient_id'], array_diff(array_keys($attributes), ['patient_id']));

        return PatientFingerprint::where('patient_id', $patientId)->firstOrFail();
    }

    private function encodeDimension(string $dimension, array $input): array
    {
        try {
            $response = AiServiceClient::request()->timeout(30)->post(
                "{$this->aiBaseUrl}/api/ai/fingerprint/encode/{$dimension}", $input
            );
        } catch (ConnectionException) {
            throw new UnexpectedValueException('Fingerprint service unavailable.');
        }
        if ($response->status() === 422) {
            throw new DomainException('Fingerprint inputs were rejected.');
        }
        $data = $response->json();
        $version = $data['encoder_version'] ?? null;
        if (! $response->successful() || ! is_array($data)
            || ($data['patient_id'] ?? null) !== $input['patient_id']
            || ($data['dimension'] ?? null) !== $dimension
            || ! is_string($version) || ! PatientFingerprint::supportsVersion($version)
            || ! is_numeric($data['confidence'] ?? null) || ! is_finite((float) $data['confidence'])
            || $data['confidence'] < 0 || $data['confidence'] > 1 || ! is_string($data['vector'] ?? null)) {
            throw new UnexpectedValueException('Invalid fingerprint response.');
        }
        $values = json_decode($data['vector']);
        if (! is_array($values) || count($values) !== 256 || ! array_filter($values)) {
            throw new UnexpectedValueException('Missing fingerprint vector.');
        }
        foreach ($values as $value) {
            if ((! is_float($value) && ! is_int($value)) || ! is_finite($value) || abs($value) > 1) {
                throw new UnexpectedValueException('Invalid fingerprint value.');
            }
        }

        return $data;
    }

    /**
     * Search for similar patients using dimensional fingerprint fusion.
     */
    public function searchSimilar(
        int $patientId,
        array $weights = [],
        int $limit = 10,
        string $context = 'point_of_care',
    ): array {
        $fingerprint = PatientFingerprint::where('patient_id', $patientId)->first();

        if (! $fingerprint || ! $fingerprint->isUsable()) {
            return ['results' => [], 'meta' => [
                'query_patient_id' => $patientId, 'weights_used' => [],
                'weights_customized' => ! empty($weights), 'dimensions_available' => [false, false, false],
                'result_count' => 0, 'error' => 'Patient has no usable fingerprint data',
            ]];
        }

        // Resolve weights: custom overrides or active default
        $resolvedWeights = $this->resolveWeights($weights, $fingerprint);
        $isCustom = ! empty($weights);
        if (array_sum($resolvedWeights) <= 0) {
            return ['results' => [], 'meta' => [
                'query_patient_id' => $patientId, 'weights_used' => $resolvedWeights,
                'weights_customized' => $isCustom, 'dimensions_available' => $fingerprint->dimension_mask,
                'result_count' => 0, 'error' => 'Give an available dimension a positive weight.',
            ]];
        }

        // Build pgvector similarity query per available dimension
        $results = $this->executeSimilarityQuery($fingerprint, $resolvedWeights, $limit);

        // Generate explanations for top results
        if (! config('beta.synthetic') && $fingerprint->encoder_version !== 'structured-v3') {
            $results = $this->enrichWithExplanations($patientId, $results);
        }

        return [
            'results' => $results,
            'meta' => [
                'query_patient_id' => $patientId,
                'encoder_version' => $fingerprint->encoder_version,
                'weights_used' => $resolvedWeights,
                'weights_customized' => $isCustom,
                'dimensions_available' => $fingerprint->dimension_mask,
                'result_count' => count($results),
            ],
        ];
    }

    /**
     * Execute the multi-dimensional pgvector similarity query.
     *
     * Uses parameterized queries throughout to prevent SQL injection.
     * Weights are cast to float and clamped before use.
     */
    private function executeSimilarityQuery(
        PatientFingerprint $fingerprint,
        array $weights,
        int $limit,
    ): array {
        $patientId = (int) $fingerprint->patient_id;

        // Only compare a dimension present on both sides with a positive
        // weight. Columns come from this fixed list, never request parameters.
        $parts = [];
        $shared = [];
        $contributions = [];
        $weightSum = 0.0;
        foreach (['genomic', 'volumetric', 'clinical'] as $dimension) {
            $weight = max(0.0, min(1.0, (float) ($weights[$dimension] ?? 0)));
            if (! $fingerprint->{$dimension.'_available'} || $weight === 0.0) {
                continue;
            }
            $available = "pf.{$dimension}_available AND pf.{$dimension}_vector IS NOT NULL AND qf.{$dimension}_vector IS NOT NULL";
            $score = "CASE WHEN {$available} THEN 1 - (pf.{$dimension}_vector <=> qf.{$dimension}_vector) END";
            $parts[] = "{$score} AS {$dimension}_sim";
            $shared[] = "({$available})";
            $contributions[] = "COALESCE(({$score}) * {$weight}, 0)";
            $weightSum += $weight;
        }
        if ($parts === []) {
            return [];
        }

        $simColumns = implode(', ', $parts);
        $matching = implode(' OR ', $shared);
        $compositeTerms = implode(' + ', $contributions);
        $sql = "
            WITH qf AS (
                SELECT genomic_vector, volumetric_vector, clinical_vector, encoder_version
                FROM clinical.patient_fingerprints
                WHERE patient_id = :query_pid
            )
            SELECT pf.patient_id, {$simColumns},
                ({$compositeTerms}) / {$weightSum} AS composite_score
            FROM clinical.patient_fingerprints pf, qf
            WHERE pf.patient_id != :exclude_pid
              AND pf.encoder_version = qf.encoder_version
              AND ({$matching})
            ORDER BY composite_score DESC, pf.patient_id
            LIMIT :lim
        ";

        $rows = DB::connection('pgsql')->select($sql, [
            'query_pid' => $patientId,
            'exclude_pid' => $patientId,
            'lim' => $limit,
        ]);

        return array_map(function ($row) {
            return [
                'patient_id' => $row->patient_id,
                'composite_score' => round((float) $row->composite_score, 4),
                'genomic_similarity' => isset($row->genomic_sim) ? round((float) $row->genomic_sim, 4) : null,
                'volumetric_similarity' => isset($row->volumetric_sim) ? round((float) $row->volumetric_sim, 4) : null,
                'clinical_similarity' => isset($row->clinical_sim) ? round((float) $row->clinical_sim, 4) : null,
                'dimensions_matched' => array_values(array_filter(
                    ['genomic', 'volumetric', 'clinical'],
                    fn ($dimension) => isset($row->{$dimension.'_sim'})
                )),
            ];
        }, $rows);
    }

    /**
     * Resolve weights from user input or active default.
     */
    private function resolveWeights(array $customWeights, PatientFingerprint $fingerprint): array
    {
        $weights = $customWeights !== []
            ? array_replace(['genomic' => 0, 'volumetric' => 0, 'clinical' => 0], $customWeights)
            : (FusionWeightConfig::active()->first()?->dimension_weights
                ?? ['genomic' => 0.34, 'volumetric' => 0.33, 'clinical' => 0.33]);

        // Zero out weights for missing dimensions and renormalize
        if (! $fingerprint->genomic_available) {
            $weights['genomic'] = 0;
        }
        if (! $fingerprint->volumetric_available) {
            $weights['volumetric'] = 0;
        }
        if (! $fingerprint->clinical_available) {
            $weights['clinical'] = 0;
        }

        $sum = array_sum($weights);
        if ($sum > 0) {
            $weights = array_map(fn ($w) => $w / $sum, $weights);
        }

        return $weights;
    }

    /**
     * Call Python AI service to encode genomic dimension.
     */
    private function encodeGenomicDimension(ClinicalPatient $patient): ?array
    {
        $variants = $patient->genomicVariants->filter(fn ($variant) => filled($variant->gene))->values();
        if ($variants->isEmpty()) {
            return null;
        }

        return $this->encodeDimension('genomic', [
            'patient_id' => $patient->id,
            'variants' => $variants->map(fn ($v) => [
                'gene' => $v->gene,
                'variant' => $v->variant,
                'variant_type' => $v->variant_type,
                'allele_frequency' => $v->allele_frequency,
                'clinical_significance' => $v->clinical_significance,
                'zygosity' => $v->zygosity,
                'actionability' => $v->actionability,
            ])->toArray(),
        ]);
    }

    /**
     * Call Python AI service to encode volumetric dimension.
     */
    private function encodeVolumetricDimension(ClinicalPatient $patient): ?array
    {
        $studies = $patient->imagingStudies;
        if ($studies->isEmpty()) {
            return null;
        }

        return $this->encodeDimension('volumetric', [
            'patient_id' => $patient->id,
            'studies' => $studies->map(fn ($s) => [
                'modality' => $s->modality,
                'body_part' => $s->body_part,
                'study_date' => $s->study_date,
                'measurements' => $s->imagingMeasurements->map(fn ($m) => [
                    'measurement_type' => $m->measurement_type,
                    'value_numeric' => $m->value_numeric,
                    'unit' => $m->unit,
                    'target_lesion' => (bool) $m->target_lesion,
                    'measured_at' => $m->measured_at,
                ])->toArray(),
                'segmentations' => $s->segmentations->map(fn ($seg) => [
                    'volume_mm3' => $seg->volume_mm3,
                    'label' => $seg->label,
                ])->toArray(),
            ])->toArray(),
        ]);
    }

    /**
     * Call Python AI service to encode clinical dimension.
     */
    private function encodeClinicalDimension(ClinicalPatient $patient): ?array
    {
        $hasData = $patient->conditions->isNotEmpty()
                || $patient->medications->isNotEmpty()
                || $patient->measurements->isNotEmpty()
                || $patient->visits->isNotEmpty()
                || $patient->drugEras->isNotEmpty();

        if (! $hasData) {
            return null;
        }

        return $this->encodeDimension('clinical', [
            'patient_id' => $patient->id,
            'conditions' => $patient->conditions->map(fn ($c) => [
                'concept_name' => $c->concept_name,
                'concept_code' => $c->concept_code,
                'domain' => $c->domain,
                'status' => $c->status,
                'severity' => $c->severity,
            ])->toArray(),
            'medications' => $patient->medications->map(fn ($m) => [
                'drug_name' => $m->drug_name,
                'dose_value' => $m->dose_value,
                'dose_unit' => $m->dose_unit,
                'frequency' => $m->frequency,
                'status' => $m->status,
                'start_date' => $m->start_date,
                'end_date' => $m->end_date,
            ])->toArray(),
            'drug_eras' => $patient->drugEras->map(fn ($d) => [
                'drug_name' => $d->drug_name,
                'era_start' => $d->era_start,
                'era_end' => $d->era_end,
                'gap_days' => $d->gap_days,
            ])->toArray(),
            'measurements' => $patient->measurements->map(fn ($m) => [
                'measurement_name' => $m->measurement_name,
                'value_numeric' => $m->value_numeric,
                'unit' => $m->unit,
                'measured_at' => $m->measured_at,
            ])->toArray(),
            'visits' => $patient->visits->map(fn ($v) => [
                'visit_type' => $v->visit_type,
                'admission_date' => $v->admission_date,
                'discharge_date' => $v->discharge_date,
            ])->toArray(),
        ]);
    }

    /**
     * Call Python AI to generate explanation for each similar patient pair.
     */
    private function enrichWithExplanations(int $queryPatientId, array $results): array
    {
        if (empty($results)) {
            return $results;
        }

        try {
            $response = AiServiceClient::request()->timeout(60)->post("{$this->aiBaseUrl}/api/ai/fingerprint/explain", [
                'query_patient_id' => $queryPatientId,
                'similar_patient_ids' => array_column($results, 'patient_id'),
            ]);

            if ($response->successful()) {
                $explanations = $response->json('explanations') ?? [];
                foreach ($results as $i => &$result) {
                    $result['explanation'] = $explanations[$i] ?? null;
                }
            }
        } catch (\Exception $e) {
            \Log::warning('Explanation service unavailable.', ['type' => $e::class]);
        }

        return $results;
    }

    /**
     * Log a similarity search for audit.
     */
    public function logSearch(
        int $queryPatientId,
        int $searchedBy,
        array $weightsUsed,
        bool $weightsCustomized,
        string $context,
        array $results,
    ): void {
        SimilaritySearch::create([
            'query_patient_id' => $queryPatientId,
            'searched_by' => $searchedBy,
            'weights_used' => $weightsUsed,
            'weights_customized' => $weightsCustomized,
            'context' => $context,
            'result_patient_ids' => array_column($results, 'patient_id'),
            'result_scores' => array_map(fn ($r) => [
                'composite' => $r['composite_score'],
                'genomic' => $r['genomic_similarity'] ?? null,
                'volumetric' => $r['volumetric_similarity'] ?? null,
                'clinical' => $r['clinical_similarity'] ?? null,
            ], $results),
            'result_count' => count($results),
        ]);
    }

    /**
     * Get fingerprint stats.
     */
    public function getStats(): array
    {
        $usable = PatientFingerprint::query()->where(function ($query) {
            $query->where('encoder_version', 'structured-v3');
            if (! config('beta.synthetic')) {
                $query->orWhereRaw("encoder_version ~ '^(ollama|sapbert)-v3-[a-f0-9]{16}$'");
            }
        });
        $total = (clone $usable)->where(fn ($q) => $q->where('genomic_available', true)
            ->orWhere('clinical_available', true)->orWhere('volumetric_available', true))->count();
        $genomic = (clone $usable)->where('genomic_available', true)->count();
        $volumetric = (clone $usable)->where('volumetric_available', true)->count();
        $clinical = (clone $usable)->where('clinical_available', true)->count();
        $full = (clone $usable)->where('genomic_available', true)
            ->where('volumetric_available', true)
            ->where('clinical_available', true)
            ->count();

        return [
            'total_fingerprinted' => $total,
            'genomic_coverage' => $genomic,
            'volumetric_coverage' => $volumetric,
            'clinical_coverage' => $clinical,
            'full_coverage' => $full,
            'outcomes_annotated' => OutcomeTrajectory::whereNotNull('clinician_rating')->count(),
        ];
    }
}
