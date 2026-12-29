<?php

namespace App\Models\Clinical;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property string|null $calculation_version
 * @property Carbon|null $computed_at
 * @property string|null $tumor_response_score
 * @property string|null $treatment_tolerance_score
 * @property string|null $lab_trajectory_score
 * @property string|null $disease_stability_score
 * @property string|null $care_intensity_score
 * @property string|null $composite_score
 */
class OutcomeTrajectory extends Model
{
    public const CALCULATION_VERSION = 'confirmed-assessments-v2';

    protected $connection = 'pgsql';

    protected $table = 'outcome_trajectories';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'tumor_response_score' => 'decimal:4',
            'treatment_tolerance_score' => 'decimal:4',
            'lab_trajectory_score' => 'decimal:4',
            'disease_stability_score' => 'decimal:4',
            'care_intensity_score' => 'decimal:4',
            'composite_score' => 'decimal:4',
            'decision_tags' => 'array',
            'assessed_at' => 'datetime',
            'computed_at' => 'datetime',
        ];
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(ClinicalPatient::class, 'patient_id');
    }

    public function assessor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assessed_by');
    }

    public function currentCalculation(): bool
    {
        return $this->calculation_version === self::CALCULATION_VERSION && $this->computed_at !== null;
    }

    public function currentComposite(): ?float
    {
        return $this->currentCalculation() && $this->composite_score !== null ? (float) $this->composite_score : null;
    }

    public function getSubScoresAttribute(): array
    {
        $current = $this->currentCalculation();

        return array_map(static fn ($score) => $current && $score !== null ? (float) $score : null, [
            'tumor_response' => $this->tumor_response_score,
            'treatment_tolerance' => $this->treatment_tolerance_score,
            'lab_trajectory' => $this->lab_trajectory_score,
            'disease_stability' => $this->disease_stability_score,
            'care_intensity' => $this->care_intensity_score,
        ]);
    }
}
