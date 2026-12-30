<?php

namespace App\Services\Imaging;

use App\Models\Clinical\ImagingMeasurement;
use App\Models\Clinical\ImagingResponseAssessment;
use App\Models\Clinical\ImagingStudy;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * RECIST response assessment: stored listings, manual creation, computed
 * assessments, previews, and the shared baseline-vs-current categorisation.
 * A comparison the recorded measurements cannot support is NE, without numbers.
 * ai/app/services/response_assessment.py has the same pairing rules, but sees two
 * studies only, so it cannot know the nadir.
 * Returns arrays/collections/result tuples; the controller owns validation
 * and HTTP envelopes.
 */
class ImagingResponseAssessmentService
{
    private const VERSION = 'paired-targets-nadir-v3';

    /** Lengths are compared as whole millionths of a mm, the precision stored. */
    private const UNITS_PER_MM = 1_000_000;

    /** Largest length accepted, so sums stay exact. No lesion comes near it. */
    private const MAX_MM = 100_000;

    public function __construct(private readonly ImagingFormatter $formatter) {}

    /**
     * Stored assessments for a patient, or null when none exist (caller then
     * falls back to computeRecistAssessments()).
     */
    public function storedAssessments(int $personId): ?Collection
    {
        $stored = ImagingResponseAssessment::where('patient_id', $personId)
            ->with([
                'baselineStudy' => fn ($query) => $query->withCount(['imagingMeasurements', 'segmentations'])->with('imagingMeasurements'),
                'currentStudy' => fn ($query) => $query->withCount(['imagingMeasurements', 'segmentations'])->with('imagingMeasurements'),
            ])
            ->orderByDesc('assessment_date')
            ->orderByDesc('id')
            ->get();

        if ($stored->isEmpty()) {
            return null;
        }
        $studies = $this->studiesInOrder($personId)->get();

        return $stored
            ->map(function (ImagingResponseAssessment $assessment) use ($studies) {
                $row = $this->formatter->formatResponseAssessment($assessment);
                if ($row['source_type'] !== 'computed') {
                    return $row;
                }

                $current = $assessment->calculation_version === self::VERSION
                    && $assessment->baselineStudy && $assessment->currentStudy;
                if ($current) {
                    // A correction or deletion can invalidate an earlier comparison.
                    // Never change a stored record in a read request.
                    $now = $this->compare($assessment->baselineStudy, $assessment->currentStudy, $row['criteria_type'], $studies);
                    foreach (['response_category', 'baseline_value', 'nadir_value', 'current_value', 'percent_change_from_baseline'] as $key) {
                        if ($row[$key] !== $now[$key]) {
                            $current = false;
                            break;
                        }
                    }
                }

                if (! $current) {
                    return array_replace($row, $this->notEvaluable('the calculation or measurements changed. Recompute this comparison.'), [
                        'is_confirmed' => false,
                        'requires_recalculation' => true,
                    ]);
                }

                return $row;
            })
            ->values();
    }

    public function createManual(int $personId, array $validated, ?int $assessedBy): array
    {
        $baselineStudy = ImagingStudy::where('id', $validated['baseline_study_id'])
            ->where('patient_id', $personId)
            ->first();

        if (! $baselineStudy) {
            return ['ok' => false, 'status' => 404, 'message' => 'Baseline study not found for this patient'];
        }

        $currentStudy = ImagingStudy::where('id', $validated['current_study_id'])
            ->where('patient_id', $personId)
            ->first();

        if (! $currentStudy) {
            return ['ok' => false, 'status' => 404, 'message' => 'Current study not found for this patient'];
        }

        $assessment = ImagingResponseAssessment::create(array_merge($validated, [
            'patient_id' => $personId,
            'assessed_by' => $assessedBy,
            'is_confirmed' => $validated['is_confirmed'] ?? false,
            'source_type' => 'manual',
        ]))->load(['baselineStudy', 'currentStudy']);

        return ['ok' => true, 'data' => $this->formatter->formatResponseAssessment($assessment)];
    }

    public function computeResponse(int $personId, array $validated, ?int $assessedBy): array
    {
        $currentStudy = ImagingStudy::where('id', $validated['current_study_id'])
            ->where('patient_id', $personId)
            ->with('imagingMeasurements')
            ->first();

        if (! $currentStudy) {
            return ['ok' => false, 'status' => 404, 'message' => 'Current study not found for this patient'];
        }

        $studies = $this->studiesInOrder($personId)->get();

        // A requested baseline is never swapped for another study
        if (isset($validated['baseline_study_id'])) {
            $baselineStudy = ImagingStudy::where('id', $validated['baseline_study_id'])
                ->where('patient_id', $personId)
                ->with('imagingMeasurements')
                ->first();

            if (! $baselineStudy) {
                return ['ok' => false, 'status' => 404, 'message' => 'Baseline study not found for this patient'];
            }
        } else {
            $baselineStudy = $this->baselineOf($studies);
        }

        if (! $baselineStudy || $baselineStudy->id === $currentStudy->id) {
            return ['ok' => false, 'status' => 422, 'message' => 'Need at least two distinct studies for assessment'];
        }

        $criteriaType = $this->criteriaType($validated);
        $result = $this->compare($baselineStudy, $currentStudy, $criteriaType, $studies);

        $comparison = [
            'patient_id' => $personId,
            'criteria_type' => $criteriaType,
            'baseline_study_id' => $baselineStudy->id,
            'current_study_id' => $currentStudy->id,
            'source_type' => 'computed',
        ];
        // Running the same comparison again must not undo a clinician's confirmation.
        $confirmed = ImagingResponseAssessment::where($comparison)->where('is_confirmed', true)
            ->where('calculation_version', self::VERSION)->first();
        if ($confirmed && $this->sameResult($this->formatter->formatResponseAssessment($confirmed), $result)) {
            return ['ok' => true, 'data' => $this->formatter->formatResponseAssessment($confirmed->load(['baselineStudy', 'currentStudy']))];
        }

        $assessment = ImagingResponseAssessment::updateOrCreate($comparison, [
            'assessment_date' => now()->toDateString(),
            'body_site' => $currentStudy->body_part,
            ...$result,
            'calculation_version' => self::VERSION,
            'is_confirmed' => false,
            'assessed_by' => $assessedBy,
            'source_id' => "baseline:{$baselineStudy->id};current:{$currentStudy->id}",
        ])->load(['baselineStudy', 'currentStudy']);

        return ['ok' => true, 'data' => $this->formatter->formatResponseAssessment($assessment)];
    }

    public function assessPreview(int $personId, array $validated): array
    {
        $criteriaType = $this->criteriaType($validated);

        $currentStudy = ImagingStudy::where('id', $validated['current_study_id'])
            ->where('patient_id', $personId)
            ->with('imagingMeasurements')
            ->first();

        if (! $currentStudy) {
            return ['ok' => false, 'status' => 404, 'message' => 'Current study not found for this patient'];
        }

        $studies = $this->studiesInOrder($personId)->get();
        $baselineStudy = $this->baselineOf($studies);

        if (! $baselineStudy || $baselineStudy->id === $currentStudy->id) {
            return ['ok' => true, 'data' => [
                'criteria_type' => $criteriaType,
                ...$this->notEvaluable('there is no earlier study to compare with.'),
            ]];
        }

        return ['ok' => true, 'data' => [
            'criteria_type' => $criteriaType,
            ...$this->compare($baselineStudy, $currentStudy, $criteriaType, $studies),
        ]];
    }

    /**
     * Compute RECIST assessments across every study after the baseline.
     *
     * @return array{ok: bool, message: string, data: array}
     */
    public function computeRecistAssessments(int $patientId): array
    {
        $studies = $this->studiesInOrder($patientId)->get();

        if ($studies->count() < 2) {
            return ['ok' => true, 'message' => 'Insufficient studies for response assessment', 'data' => []];
        }

        $assessments = [];
        $baseline = $this->baselineOf($studies);

        foreach ($studies->skipUntil(fn (ImagingStudy $study) => $study->id === $baseline->id)->skip(1) as $current) {
            $assessments[] = $this->computedResponsePayload(
                $patientId,
                $baseline,
                $current,
                'recist',
                $this->compare($baseline, $current, 'recist', $studies)
            );
        }

        return ['ok' => true, 'message' => 'Response assessments retrieved', 'data' => $assessments];
    }

    /** The first study with target lesions. An earlier scan without them has nothing to compare. */
    private function baselineOf(Collection $studies): ?ImagingStudy
    {
        return $studies->first(fn (ImagingStudy $study) => $this->targets($study)->isNotEmpty()) ?? $studies->first();
    }

    /**
     * @param  array<string, mixed>  $stored
     * @param  array<string, mixed>  $result
     */
    private function sameResult(array $stored, array $result): bool
    {
        foreach (['response_category', 'baseline_value', 'nadir_value', 'current_value'] as $key) {
            if ($stored[$key] !== $result[$key]) {
                return false;
            }
        }

        return true;
    }

    /** Undated studies come last, and studies on one day keep a fixed order. */
    private function studiesInOrder(int $patientId): Builder
    {
        return ImagingStudy::where('patient_id', $patientId)
            ->orderByRaw('study_date ASC NULLS LAST')
            ->orderBy('id')
            ->with('imagingMeasurements');
    }

    private function criteriaType(array $validated): string
    {
        $type = $this->text($validated['criteria_type'] ?? null);

        return $type === '' || $type === 'auto' ? 'recist' : $type;
    }

    /**
     * Compare two studies, or say why they cannot be compared. The studies between
     * them supply the nadir, the smallest sum so far, which progression is measured from.
     *
     * @param  Collection<int, ImagingStudy>  $studies  every study of the patient
     * @return array<string, float|string|null>
     */
    private function compare(ImagingStudy $baseline, ImagingStudy $current, string $criteriaType, Collection $studies): array
    {
        if ($criteriaType !== 'recist') {
            return $this->notEvaluable('only RECIST can be calculated.');
        }

        if (! $baseline->study_date || ! $current->study_date || ! $current->study_date->gt($baseline->study_date)) {
            return $this->notEvaluable('the current study is not dated after the baseline.');
        }

        $before = $this->targets($baseline);
        $after = $this->targets($current);
        $problem = $this->mismatch($before, $after);

        if ($problem !== null) {
            return $this->notEvaluable($problem);
        }

        $baselineSum = $this->sum($before);
        $currentSum = $this->sum($after);

        if ($baselineSum === null || $currentSum === null) {
            return $this->notEvaluable('a target lesion has no usable longest diameter in mm.');
        }

        if ($baselineSum === 0) {
            return $this->notEvaluable('the baseline sum is zero.');
        }

        [$nadir, $skipped] = $this->nadir($baseline, $current, $before, $baselineSum, $studies);

        return [
            'response_category' => $this->categorize($baselineSum, $nadir, $currentSum),
            'baseline_value' => round($baselineSum / self::UNITS_PER_MM, 2),
            'nadir_value' => round($nadir / self::UNITS_PER_MM, 2),
            'current_value' => round($currentSum / self::UNITS_PER_MM, 2),
            'percent_change_from_baseline' => round((($currentSum - $baselineSum) / $baselineSum) * 100, 2),
            'percent_change_from_nadir' => $nadir > 0 ? round((($currentSum - $nadir) / $nadir) * 100, 2) : null,
            'rationale' => 'Target lesion sums compared with baseline and with the smallest earlier sum. '
                .($skipped > 0 ? "Earlier studies left out because their target lesions do not match: {$skipped}. " : '')
                .'Other lesions and new lesions are not assessed.',
        ];
    }

    /** @return array<string, string|null> */
    private function notEvaluable(string $reason): array
    {
        return [
            'response_category' => 'NE',
            'baseline_value' => null,
            'nadir_value' => null,
            'current_value' => null,
            'percent_change_from_baseline' => null,
            'percent_change_from_nadir' => null,
            'rationale' => "Not evaluable: {$reason}",
        ];
    }

    /**
     * RECIST thresholds on target lesion sums: progression against the nadir, response
     * against the baseline. Progression comes first, since a sum can rise well above the
     * nadir and still be 30% below baseline. Whole numbers keep a threshold exact.
     */
    private function categorize(int $baseline, int $nadir, int $current): string
    {
        return match (true) {
            $current === 0 => 'CR',
            // Target disease that had disappeared is back
            $nadir === 0 => 'PD',
            // At least 20% and 5 mm larger than the smallest sum
            $current * 10 >= $nadir * 12 && $current - $nadir >= 5 * self::UNITS_PER_MM => 'PD',
            // At least 30% smaller than baseline
            $current * 10 <= $baseline * 7 => 'PR',
            default => 'SD',
        };
    }

    /**
     * The smallest comparable sum from the baseline up to the current study, and
     * how many studies with target lesions in between could not be compared.
     *
     * @return array{int, int}
     */
    private function nadir(ImagingStudy $baseline, ImagingStudy $current, Collection $before, int $baselineSum, Collection $studies): array
    {
        $nadir = $baselineSum;
        $skipped = 0;
        $between = $studies->filter(fn (ImagingStudy $study) => $study->study_date
            && $study->study_date->gt($baseline->study_date) && $study->study_date->lt($current->study_date));

        foreach ($between as $study) {
            $targets = $this->targets($study);
            if ($targets->isEmpty()) {
                continue;
            }
            $sum = $this->mismatch($before, $targets) === null ? $this->sum($targets) : null;
            if ($sum === null) {
                $skipped++;
            } else {
                $nadir = min($nadir, $sum);
            }
        }

        return [$nadir, $skipped];
    }

    /**
     * Target lesions someone recorded. Model output is not evidence.
     *
     * @return Collection<int, ImagingMeasurement>
     */
    private function targets(ImagingStudy $study): Collection
    {
        return $study->imagingMeasurements
            ->filter(fn (ImagingMeasurement $m) => $m->target_lesion && $m->source_type !== 'ai_extraction')
            ->values()
            ->toBase();
    }

    /** Why the two studies' lesions do not correspond, or null when they do. */
    private function mismatch(Collection $before, Collection $after): ?string
    {
        if ($before->isEmpty() || $after->isEmpty()) {
            return 'a study has no recorded target lesions.';
        }

        $first = $before->keyBy(fn (ImagingMeasurement $m) => $this->lesionKey($m));
        $second = $after->keyBy(fn (ImagingMeasurement $m) => $this->lesionKey($m));

        if ($first->count() !== $before->count() || $second->count() !== $after->count()) {
            return 'target lesions in one study cannot be told apart.';
        }

        if ($first->count() !== $second->count() || $first->diffKeys($second)->isNotEmpty()) {
            return 'the two studies do not list the same target lesions.';
        }

        foreach ($first as $key => $lesion) {
            foreach (['body_site', 'laterality'] as $field) {
                $sites = [$this->text($lesion->$field), $this->text($second[$key]->$field)];

                if (! in_array('', $sites, true) && $sites[0] !== $sites[1]) {
                    return 'a lesion is recorded at different sites in the two studies.';
                }
            }
        }

        return null;
    }

    /** What identifies a lesion: its number, otherwise how it was labelled. */
    private function lesionKey(ImagingMeasurement $measurement): string
    {
        if ($measurement->target_lesion_number !== null) {
            return 'number:'.$measurement->target_lesion_number;
        }

        $type = $this->text($measurement->measurement_type);
        $name = $this->text($measurement->measurement_name);

        return 'label:'.json_encode([
            $type,
            $name === $type ? '' : $name, // the name defaults to the type
            $this->text($measurement->body_site),
            $this->text($measurement->laterality),
        ]);
    }

    /** Sum in millionths of a mm, or null when any lesion is unusable. */
    private function sum(Collection $targets): ?int
    {
        $sum = 0;

        foreach ($targets as $measurement) {
            // The decimal cast throws on a stored NaN
            $value = $measurement->getRawOriginal('value_numeric');

            if ($this->text($measurement->unit) !== 'mm'
                || $this->text($measurement->measurement_type) === 'perpendicular_diameter'
                || ! is_numeric($value)
                || (float) $value < 0
                || (float) $value > self::MAX_MM) {
                return null;
            }

            $sum += (int) round((float) $value * self::UNITS_PER_MM);
        }

        return $sum;
    }

    private function text(?string $value): string
    {
        return mb_strtolower(Str::squish($value ?? ''));
    }

    /** @param  array<string, float|string|null>  $result */
    private function computedResponsePayload(
        int $personId,
        ImagingStudy $baseline,
        ImagingStudy $current,
        string $criteriaType,
        array $result
    ): array {
        return [
            'id' => -$current->id,
            'person_id' => $personId,
            'criteria_type' => $criteriaType,
            'assessment_date' => $current->study_date?->toDateString() ?? now()->toDateString(),
            'body_site' => $current->body_part,
            'baseline_study_id' => $baseline->id,
            'baseline_date' => $baseline->study_date?->toDateString(),
            'current_study_id' => $current->id,
            'current_date' => $current->study_date?->toDateString(),
            ...$result,
            'is_confirmed' => false,
            'created_at' => null,
            'criteria' => strtoupper($criteriaType),
            'percent_change' => $result['percent_change_from_baseline'],
            'baseline_sum_diameters' => $result['baseline_value'],
            'current_sum_diameters' => $result['current_value'],
        ];
    }
}
