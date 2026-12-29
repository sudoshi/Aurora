<?php

namespace App\Services;

use App\Models\Clinical\OutcomeTrajectory;
use Illuminate\Http\Client\ConnectionException;
use UnexpectedValueException;

class OutcomeService
{
    private string $aiBaseUrl;

    public function __construct()
    {
        $this->aiBaseUrl = rtrim(config('services.ai.base_url', 'http://localhost:8100'), '/');
    }

    /**
     * Compute trajectory sub-scores for a patient via Python AI service.
     */
    public function computeTrajectory(int $patientId): OutcomeTrajectory
    {
        try {
            $response = AiServiceClient::request()->timeout(30)->post("{$this->aiBaseUrl}/api/ai/fingerprint/outcome/compute", [
                'patient_id' => $patientId,
            ]);
        } catch (ConnectionException) {
            throw new UnexpectedValueException('Outcome computation unavailable.');
        }

        $data = $response->json();
        if (! $response->successful() || ! is_array($data) || ($data['patient_id'] ?? null) !== $patientId
            || ($data['calculation_version'] ?? null) !== OutcomeTrajectory::CALCULATION_VERSION) {
            throw new UnexpectedValueException('Cannot verify outcome calculation.');
        }
        $scores = [];
        foreach (['tumor_response', 'treatment_tolerance', 'lab_trajectory', 'disease_stability', 'care_intensity', 'composite'] as $field) {
            $score = $data[$field] ?? null;
            if (! array_key_exists($field, $data) || ($score !== null
                && ((! is_int($score) && ! is_float($score)) || ! is_finite($score) || $score < 0 || $score > 1))) {
                throw new UnexpectedValueException('Invalid outcome calculation.');
            }
            $scores[$field.'_score'] = $score;
        }
        $hasComponents = array_filter(array_slice($scores, 0, 5), fn ($score) => $score !== null) !== [];
        if (! $hasComponents || $scores['composite_score'] === null) {
            throw new UnexpectedValueException('Insufficient outcome data.');
        }

        return OutcomeTrajectory::updateOrCreate(['patient_id' => $patientId], $scores + [
            'calculation_version' => OutcomeTrajectory::CALCULATION_VERSION,
            'computed_at' => now(),
        ]);
    }

    /**
     * Save a clinician's outcome assessment.
     */
    public function saveAssessment(int $patientId, int $assessedBy, array $data): OutcomeTrajectory
    {
        return OutcomeTrajectory::updateOrCreate(['patient_id' => $patientId], [
            'clinician_rating' => $data['clinician_rating'],
            'clinician_factors' => $data['clinician_factors'] ?? null,
            'decision_tags' => $data['decision_tags'] ?? null,
            'hindsight_note' => $data['hindsight_note'] ?? null,
            'assessed_by' => $assessedBy,
            'assessed_at' => now(),
        ]);

    }

    /**
     * Get outcome trajectory for a patient, including enrichment with patient context.
     */
    public function getTrajectory(int $patientId): ?array
    {
        $trajectory = OutcomeTrajectory::with('assessor')->where('patient_id', $patientId)->first();

        if (! $trajectory) {
            return null;
        }

        return [
            'patient_id' => $patientId,
            'computed' => [
                'composite_score' => $trajectory->currentComposite(),
                'calculation_version' => $trajectory->currentCalculation() ? $trajectory->calculation_version : null,
                'sub_scores' => $trajectory->sub_scores,
                'computed_at' => $trajectory->currentCalculation() ? $trajectory->computed_at : null,
            ],
            'assessment' => $trajectory->clinician_rating ? [
                'rating' => $trajectory->clinician_rating,
                'factors' => $trajectory->clinician_factors,
                'decision_tags' => $trajectory->decision_tags ?? [],
                'hindsight_note' => $trajectory->hindsight_note,
                'assessed_by' => $trajectory->assessor?->name,
                'assessed_at' => $trajectory->assessed_at,
            ] : null,
        ];
    }
}
