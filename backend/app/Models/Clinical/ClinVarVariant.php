<?php

namespace App\Models\Clinical;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

class ClinVarVariant extends Model
{
    protected $table = 'clinical.clinvar_variants';

    protected $hidden = ['last_sync_id'];

    protected $fillable = [
        'variation_id',
        'rs_id',
        'chromosome',
        'position',
        'reference_allele',
        'alternate_allele',
        'genome_build',
        'gene_symbol',
        'hgvs',
        'clinical_significance',
        'disease_name',
        'review_status',
        'is_pathogenic',
        'last_synced_at',
        'is_current',
    ];

    /** Variants in the latest release. Withdrawn ones are kept, but must not match a patient. */
    public function scopeCurrent(Builder $query): Builder
    {
        return $query->where('is_current', true);
    }

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'is_pathogenic' => 'boolean',
            'is_current' => 'boolean',
            'last_synced_at' => 'datetime',
        ];
    }
}
