<?php

namespace App\Models\Clinical;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property string $encoder_version
 * @property bool $genomic_available
 * @property bool $volumetric_available
 * @property bool $clinical_available
 */
class PatientFingerprint extends Model
{
    protected $connection = 'pgsql';

    protected $table = 'patient_fingerprints';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'genomic_available' => 'boolean',
            'volumetric_available' => 'boolean',
            'clinical_available' => 'boolean',
            'genomic_confidence' => 'decimal:4',
            'volumetric_confidence' => 'decimal:4',
            'clinical_confidence' => 'decimal:4',
            'genomic_encoded_at' => 'datetime',
            'volumetric_encoded_at' => 'datetime',
            'clinical_encoded_at' => 'datetime',
        ];
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(ClinicalPatient::class, 'patient_id');
    }

    public function isUsable(): bool
    {
        return $this->available_dimension_count > 0 && self::supportsVersion($this->encoder_version);
    }

    public static function supportsVersion(?string $version): bool
    {
        return $version === 'structured-v3' || (! config('beta.synthetic')
            && $version !== null && preg_match('/^(?:ollama|sapbert)-v3-[a-f0-9]{16}$/D', $version) === 1);
    }

    public function getDimensionMaskAttribute(): array
    {
        return [$this->genomic_available, $this->volumetric_available, $this->clinical_available];
    }

    public function getAvailableDimensionCountAttribute(): int
    {
        return (int) $this->genomic_available + (int) $this->volumetric_available + (int) $this->clinical_available;
    }
}
