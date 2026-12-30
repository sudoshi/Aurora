<?php

namespace App\Models\Clinical;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

class ClinVarVariant extends Model
{
    protected $table = 'clinical.clinvar_variants';

    /** Must match idx_clinvar_search, or a search reads the whole table. */
    private const SEARCH_TEXT = "(coalesce(gene_symbol, '') || ' ' || coalesce(name, '') || ' ' || coalesce(hgvs, '') || ' ' ||
        coalesce(disease_name, '') || ' VCV' || coalesce(variation_id, '') || ' ' || coalesce(rs_id, ''))";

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
        'name',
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

    /** Has this VCV or rs number, or contains the text in its gene, title, HGVS or disease. */
    public function scopeMatching(Builder $query, string $text): Builder
    {
        $text = trim($text);
        // ClinVar writes VCV000002538.127. Part of a number is a different variant.
        if (preg_match('/^VCV0*(\d+)(\.\d+)?$/i', $text, $number)) {
            return $query->where('variation_id', $number[1]);
        }
        if (preg_match('/^rs\d+$/i', $text)) {
            $query->where('rs_id', strtolower($text));
        }

        return $query->whereRaw(self::SEARCH_TEXT.' ilike ?', ['%'.addcslashes($text, '%_\\').'%']);
    }

    public function scopeGenePrefix(Builder $query, string $gene): Builder
    {
        return $query->whereRaw('upper(gene_symbol) like upper(?)', [addcslashes($gene, '%_\\').'%']);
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
