<?php

namespace App\Models;

use App\Models\Clinical\ClinicalPatient;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class CaseDiscussion extends Model
{
    use HasFactory, SoftDeletes;

    protected $table = 'app.case_discussions';

    protected $fillable = [
        'case_id',
        'user_id',
        'parent_id',
        'content',
        'domain',
        'record_ref',
        'patient_id',
    ];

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

    public function case(): BelongsTo
    {
        return $this->belongsTo(ClinicalCase::class, 'case_id');
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(ClinicalPatient::class, 'patient_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function parent(): BelongsTo
    {
        return $this->belongsTo(CaseDiscussion::class, 'parent_id');
    }

    public function replies(): HasMany
    {
        return $this->hasMany(CaseDiscussion::class, 'parent_id');
    }

    public function attachments(): HasMany
    {
        return $this->hasMany(DiscussionAttachment::class, 'discussion_id');
    }
}
