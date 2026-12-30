<?php

namespace App\Models\Clinical;

use App\Models\Concerns\SharedByAuthor;
use App\Models\User;
use Database\Factories\Clinical\ImagingCriteriaFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ImagingCriteria extends Model
{
    use HasFactory, SharedByAuthor;

    protected $connection = 'pgsql';

    protected $table = 'clinical.imaging_criteria';

    protected static function newFactory()
    {
        return ImagingCriteriaFactory::new();
    }

    protected $fillable = [
        'name',
        'criteria_type',
        'criteria_definition',
        'description',
        'is_shared',
        'created_by',
    ];

    protected $casts = [
        'criteria_definition' => 'array',
        'is_shared' => 'boolean',
    ];

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
