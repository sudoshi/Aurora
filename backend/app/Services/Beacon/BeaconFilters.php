<?php

namespace App\Services\Beacon;

use Illuminate\Database\Eloquent\Builder;

/**
 * The single list behind both /filtering_terms and query filtering, so a term
 * cannot be declared without being applied. Terms are deliberately coarse: this
 * is a public endpoint, and narrow filters would single people out.
 */
final class BeaconFilters
{
    private const TERMS = [
        'NCIT:C16576' => ['label' => 'Female', 'type' => 'NCI Thesaurus', 'sex' => ['female', 'f']],
        'NCIT:C20197' => ['label' => 'Male', 'type' => 'NCI Thesaurus', 'sex' => ['male', 'm']],
        'SO:0001483' => ['label' => 'SNV', 'type' => 'Sequence types and features ontology', 'variant_type' => ['snv', 'snp']],
    ];

    /** @return list<array{type: string, id: string, label: string, scopes: list<string>}> */
    public static function declared(): array
    {
        return array_map(fn (string $id, array $term): array => [
            'type' => $term['type'],
            'id' => $id,
            'label' => $term['label'],
            'scopes' => ['genomicVariant'],
        ], array_keys(self::TERMS), array_values(self::TERMS));
    }

    /** @return list<array<string, string>> */
    public static function resources(): array
    {
        return [
            ['id' => 'ncit', 'name' => 'NCI Thesaurus', 'url' => 'http://purl.obolibrary.org/obo/ncit.owl', 'nameSpacePrefix' => 'NCIT', 'iriPrefix' => 'http://purl.obolibrary.org/obo/NCIT_'],
            ['id' => 'so', 'name' => 'Sequence types and features ontology', 'url' => 'http://purl.obolibrary.org/obo/so.owl', 'nameSpacePrefix' => 'SO', 'iriPrefix' => 'http://purl.obolibrary.org/obo/SO_'],
        ];
    }

    /**
     * Applies a comma-separated filters parameter; all filters must hold.
     *
     * @throws UnsupportedBeaconFilterException because ignoring a filter would answer a different question
     */
    public static function apply(Builder $query, mixed $filters): void
    {
        if ($filters === null || $filters === '') {
            return;
        }
        if (! is_string($filters)) {
            throw new UnsupportedBeaconFilterException('filters must be a comma-separated list of term ids.');
        }

        foreach (array_map('trim', explode(',', $filters)) as $id) {
            $term = self::TERMS[$id]
                ?? throw new UnsupportedBeaconFilterException('Unsupported filter. See /filtering_terms for the supported ids.');

            if (isset($term['sex'])) {
                $query->whereHas('patient', fn (Builder $patient) => $patient->whereIn($patient->raw('lower(sex)'), $term['sex']));
            } else {
                $query->whereIn($query->raw('lower(variant_type)'), $term['variant_type']);
            }
        }
    }
}
