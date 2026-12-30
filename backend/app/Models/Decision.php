<?php

namespace App\Models;

use App\Models\Clinical\ClinicalPatient;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Decision extends Model
{
    use HasFactory;

    protected $table = 'app.decisions';

    protected $fillable = [
        'case_id',
        'session_id',
        'patient_id',
        'proposed_by',
        'decision_type',
        'recommendation',
        'rationale',
        'guideline_reference',
        'status',
        'finalized_at',
        'finalized_by',
        'urgency',
        'record_refs',
        'board_review',
        'ai_generated',
        'ai_model',
        'ai_confidence',
        'ai_rationale',
        'ai_sources',
        'ai_drafted_at',
        'ai_review_metrics',
    ];

    protected function casts(): array
    {
        return [
            'finalized_at' => 'datetime',
            'record_refs' => 'array',
            'board_review' => 'array',
            'ai_generated' => 'boolean',
            'ai_confidence' => 'float',
            'ai_sources' => 'array',
            'ai_review_metrics' => 'array',
            'ai_drafted_at' => 'datetime',
        ];
    }

    // ── Relationships ────────────────────────────────────────────────────

    /**
     * Limit to rows whose case the user may open. Archived cases stay visible to
     * their team so decision history is not lost; rows without a case are
     * patient-level and follow the open-workspace model (decision D1).
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        return $query->where(fn (Builder $q) => $q
            ->whereNull('case_id')
            ->orWhereIn('case_id', ClinicalCase::withTrashed()->accessibleTo($user)->select('id')));
    }

    /** Leaves out decisions of archived cases, which can no longer be opened from a list. */
    public function scopeInOpenableCase(Builder $query): Builder
    {
        return $query->where(fn (Builder $q) => $q->whereNull('case_id')->orWhereHas('clinicalCase'));
    }

    public function clinicalCase(): BelongsTo
    {
        return $this->belongsTo(ClinicalCase::class, 'case_id');
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(ClinicalPatient::class, 'patient_id');
    }

    public function session(): BelongsTo
    {
        return $this->belongsTo(Session::class);
    }

    public function proposer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'proposed_by');
    }

    public function finalizer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'finalized_by');
    }

    public function votes(): HasMany
    {
        return $this->hasMany(DecisionVote::class);
    }

    public function followUps(): HasMany
    {
        return $this->hasMany(FollowUp::class);
    }
}
