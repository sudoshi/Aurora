<?php

namespace App\Services\RareDisease;

use App\Models\DiagnosticOdyssey;
use Illuminate\Support\Facades\DB;

/**
 * Imports GA4GH Phenopackets v2 phenotypicFeatures into an odyssey.
 * Idempotent on (odyssey_id, hpo_id): terms already present are skipped.
 * Scope: phenotype-level (genomic interpretations land in Plan 3).
 */
class PhenopacketImporter
{
    /**
     * @param  array<string, mixed>  $packet
     * @return array{imported:int, skipped:int}
     */
    public function importInto(DiagnosticOdyssey $odyssey, array $packet, int $actorId): array
    {
        $features = $packet['phenotypicFeatures'] ?? [];
        if (! is_array($features)) {
            throw new InvalidPhenopacketException('phenotypicFeatures must be an array.');
        }

        // Validate everything first so a bad entry cannot leave a partial import.
        $rows = array_map($this->toRow(...), array_values($features));

        return DB::transaction(function () use ($odyssey, $rows, $actorId): array {
            $existing = $odyssey->phenotypeFeatures()->pluck('hpo_id')->all();
            $new = collect($rows)->unique('hpo_id')->whereNotIn('hpo_id', $existing);

            foreach ($new as $row) {
                $odyssey->phenotypeFeatures()->create($row + ['evidence' => null, 'recorded_by' => $actorId]);
            }

            return ['imported' => $new->count(), 'skipped' => count($rows) - $new->count()];
        });
    }

    /** @return array<string, mixed> */
    private function toRow(mixed $feature): array
    {
        if (! is_array($feature)) {
            throw new InvalidPhenopacketException('Each phenotypicFeatures entry must be an object.');
        }

        $hpoId = $this->termId(data_get($feature, 'type.id'), 'type')
            ?? throw new InvalidPhenopacketException('Invalid HPO id in phenotypicFeatures: null');
        $excluded = $feature['excluded'] ?? false;
        if (! is_bool($excluded)) {
            // Casting "false" to bool would record an absent phenotype as its opposite.
            throw new InvalidPhenopacketException("excluded must be a boolean for {$hpoId}.");
        }
        $label = data_get($feature, 'type.label');

        return [
            'hpo_id' => $hpoId,
            'hpo_label' => is_string($label) && $label !== '' ? mb_substr($label, 0, 255) : $hpoId,
            'excluded' => $excluded,
            'onset_hpo_id' => $this->termId(data_get($feature, 'onset.ontologyClass.id'), 'onset'),
            'severity_hpo_id' => $this->termId(data_get($feature, 'severity.id'), 'severity'),
            'frequency_hpo_id' => $this->termId(data_get($feature, 'frequency.id'), 'frequency'),
        ];
    }

    private function termId(mixed $id, string $field): ?string
    {
        if ($id === null || $id === '') {
            return null;
        }

        if (! is_string($id) || ! preg_match('/^HP:\d{7}$/', $id)) {
            throw new InvalidPhenopacketException("Invalid HPO id in phenotypicFeatures ({$field}): ".json_encode($id));
        }

        return $id;
    }
}
