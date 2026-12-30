<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Event extends Model
{
    use HasFactory;

    protected $table = 'dev.events';

    protected $fillable = [
        'title',
        'time',
        'duration',
        'location',
        'category',
        'description',
        'team',
        'related_items',
        'created_by',
    ];

    protected $casts = [
        'time' => 'datetime',
        'duration' => 'integer',
        'created_by' => 'integer',
        'team' => 'array',
        'related_items' => 'array',
    ];

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * The team members associated with this event
     */
    public function teamMembers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'dev.event_team_members', 'event_id', 'user_id')
            ->withPivot('role')
            ->withTimestamps();
    }

    /**
     * The patients associated with this event
     */
    public function patients(): BelongsToMany
    {
        return $this->belongsToMany(Patient::class, 'dev.event_patients', 'event_id', 'patient_id')
            ->withTimestamps();
    }
}
