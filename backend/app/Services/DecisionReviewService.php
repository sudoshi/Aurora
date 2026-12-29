<?php

namespace App\Services;

use App\Models\ClinicalCase;
use App\Models\Decision;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;

final class DecisionReviewService
{
    private const MINUTES = 30;

    /**
     * Bind the immutable draft to the case, patient and reviewer. The opaque
     * reference alone cannot open a draft or confer access to a case.
     *
     * @param  array<string, mixed>  $draft
     * @return array<string, mixed>
     */
    public function stage(ClinicalCase $case, int $user, array $draft): array
    {
        $validated = Validator::make($draft, [
            'decision_type' => 'required|in:treatment_recommendation,diagnostic_workup,referral,monitoring_plan,palliative,other',
            'recommendation' => 'required|string|max:8192',
            'rationale' => 'nullable|string|max:8192',
            'confidence' => 'required|numeric|between:0,1',
            'model' => 'required|string|max:255',
            'sources' => 'present|array|list|max:60',
            'sources.*.id' => 'required|string|max:255',
            'sources.*.type' => 'required|string|max:64',
        ])->validate();

        $reference = (string) Str::uuid();
        $issued = now();
        $expires = $issued->copy()->addMinutes(self::MINUTES);
        $snapshot = Crypt::encryptString(json_encode([
            'at' => $issued->timestamp,
            'patient_id' => $case->patient_id,
            'draft' => $validated,
        ], JSON_THROW_ON_ERROR));
        if (! Cache::put($this->key($case->id, $user, $reference), $snapshot, $expires)) {
            throw new RuntimeException('Draft cache is unavailable.');
        }

        return [...$draft, 'draft_id' => $reference, 'expires_at' => $expires->toIso8601String()];
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    public function record(array $attributes): Decision
    {
        $key = $this->key($attributes['case_id'], $attributes['proposed_by'], $attributes['draft_id']);
        $saved = Cache::lock($key.':review', 20)->get(function () use ($key, $attributes) {
            $encrypted = Cache::get($key);
            if (! is_string($encrypted)) {
                throw $this->expired();
            }
            $snapshot = json_decode(Crypt::decryptString($encrypted), true, flags: JSON_THROW_ON_ERROR);
            $elapsed = now()->timestamp - $snapshot['at'];
            if ($snapshot['patient_id'] !== $attributes['patient_id'] || $elapsed < 0 || $elapsed >= self::MINUTES * 60) {
                throw $this->expired();
            }

            $draft = $snapshot['draft'];
            $review = $attributes['ai_review'];
            $indices = $review['accepted_source_indices'];
            $sources = $draft['sources'];
            $accepted = array_intersect_key($sources, array_flip($indices));
            if (count($accepted) !== count($indices)) {
                throw ValidationException::withMessages(['ai_review.accepted_source_indices' => 'Choose only sources in this draft.']);
            }
            $confidence = $review['reviewer_confidence'] ?? null;
            $metrics = [
                'review_seconds' => $elapsed,
                'recommendation_edit_bytes' => $this->distance($draft['recommendation'], $attributes['recommendation']),
                'rationale_edit_bytes' => $this->distance($draft['rationale'] ?? '', $attributes['rationale'] ?? ''),
                'type_changed' => $draft['decision_type'] !== $attributes['decision_type'],
                'sources_kept' => count($accepted),
                'sources_rejected' => count($sources) - count($accepted),
                'reviewer_confidence' => $confidence === null ? null : (float) $confidence,
                'confidence_delta' => $confidence === null ? null : round($confidence - $draft['confidence'], 3),
            ];
            unset($attributes['draft_id'], $attributes['ai_review'], $attributes['ai_rationale']);
            $decision = Decision::create([
                ...$attributes,
                'ai_generated' => true,
                'ai_model' => $draft['model'],
                'ai_confidence' => $draft['confidence'],
                'ai_drafted_at' => now()->setTimestamp($snapshot['at']),
                'ai_sources' => array_values($accepted),
                'ai_review_metrics' => $metrics,
            ]);
            Cache::forget($key);

            return $decision;
        });
        if (! $saved instanceof Decision) {
            throw ValidationException::withMessages(['draft_id' => 'A review of this draft is already in progress.']);
        }

        return $saved;
    }

    private function key(int $case, int $user, string $draft): string
    {
        return "decision-draft:{$user}:{$case}:{$draft}";
    }

    private function expired(): ValidationException
    {
        return ValidationException::withMessages(['draft_id' => 'Draft expired or no longer available. Request a new draft.']);
    }

    // PHP measures Levenshtein distance in UTF-8 bytes. Bound both inputs so a
    // review of a long narrative cannot cause unbounded quadratic work.
    private function distance(string $original, string $reviewed): ?int
    {
        if (max(strlen($original), strlen($reviewed)) > 8192) {
            return null;
        }

        return levenshtein($original, $reviewed);
    }
}
