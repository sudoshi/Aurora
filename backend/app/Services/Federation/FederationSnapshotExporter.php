<?php

namespace App\Services\Federation;

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\Condition;
use App\Models\Clinical\GenomicVariant;
use App\Models\Clinical\PatientIdentifier;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Log;

/**
 * Writes the de-identified cohort snapshot read by the federation relay.
 *
 * Every exported field is built here from an allow-list: one fingerprint vector,
 * age, coded conditions and gene symbols. Free text (concept_name, variant) is
 * never exported because it can carry identifiers.
 */
class FederationSnapshotExporter
{
    public const REPRESENTATIONS = ['clinical', 'genomic', 'volumetric'];

    private const DIMENSION = 256;

    private const CHUNK = 500;

    // HIPAA Safe Harbor: ages 90 and over form a single category.
    private const AGE_TOP_CODE = 90;

    private const CODE_PATTERNS = [
        'ICD10' => '/^[A-Z]\d[0-9A-Z](\.[0-9A-Z]{1,4})?$/',
        'ICD10CM' => '/^[A-Z]\d[0-9A-Z](\.[0-9A-Z]{1,4})?$/',
        'SNOMED' => '/^\d{6,18}$/',
    ];

    private const GENE_PATTERN = '/^[A-Z][A-Z0-9-]{1,14}$/';

    /**
     * @param  list<string>  $sources  clinical.patients.source_type values
     * @return array{patients: int, path: string, embedding_model: string}
     */
    public function export(string $representation, array $sources, string $approvedBy): array
    {
        $this->authorize($representation, $sources, $approvedBy);

        // Random order, so a row's position says nothing about patient_id.
        $ids = $this->eligible($representation, $sources)->pluck('patients.id')->shuffle();

        $minimum = (int) config('federation.export.min_patients');
        if ($ids->count() < $minimum) {
            throw new SnapshotExportException("Fewer than {$minimum} eligible patients; nothing was exported.");
        }

        $model = "fingerprint:{$representation}:{$this->encoderVersion($representation, $sources)}";
        $path = (string) config('federation.export.path');
        $this->write($path, $model, $representation, $ids);

        Log::info('federation.snapshot_exported', [
            'approved_by' => $approvedBy,
            'sources' => $sources,
            'embedding_model' => $model,
            'patients' => $ids->count(),
            'sha256' => hash_file('sha256', $path),
        ]);

        return ['patients' => $ids->count(), 'path' => $path, 'embedding_model' => $model];
    }

    /** @param  list<string>  $sources */
    private function authorize(string $representation, array $sources, string $approvedBy): void
    {
        if (config('federation.export.enabled') !== true) {
            throw new SnapshotExportException('Federation export is disabled (FEDERATION_EXPORT_ENABLED).');
        }
        if (! in_array($representation, self::REPRESENTATIONS, true)) {
            throw new SnapshotExportException('--representation must be one of: '.implode(', ', self::REPRESENTATIONS).'.');
        }
        if (trim($approvedBy) === '') {
            throw new SnapshotExportException('--approved-by is required.');
        }
        if ($sources === []) {
            throw new SnapshotExportException('At least one --source is required.');
        }
        $unapproved = array_diff($sources, (array) config('federation.export.approved_sources'));
        if ($unapproved !== []) {
            throw new SnapshotExportException(
                'Not in FEDERATION_EXPORT_APPROVED_SOURCES: '.implode(', ', $unapproved).'.'
            );
        }
    }

    /**
     * @param  list<string>  $sources
     * @return Builder<ClinicalPatient>
     */
    private function eligible(string $representation, array $sources): Builder
    {
        return ClinicalPatient::query()
            ->join('patient_fingerprints as pf', 'pf.patient_id', '=', 'patients.id')
            ->whereIn('patients.source_type', $sources)
            ->where("pf.{$representation}_available", true)
            ->whereNotNull("pf.{$representation}_vector");
    }

    /** @param  list<string>  $sources */
    private function encoderVersion(string $representation, array $sources): string
    {
        $versions = $this->eligible($representation, $sources)->distinct()->pluck('pf.encoder_version');
        if ($versions->count() !== 1) {
            throw new SnapshotExportException(
                'Fingerprints come from several encoder versions and are not comparable: '
                .$versions->sort()->implode(', ').'. Re-encode them first.'
            );
        }

        return (string) $versions->first();
    }

    /** @param  Collection<int, int>  $ids */
    private function write(string $path, string $model, string $representation, Collection $ids): void
    {
        $directory = dirname($path);
        if (! is_dir($directory) && ! @mkdir($directory, 0700, true) && ! is_dir($directory)) {
            throw new SnapshotExportException('The snapshot directory could not be created.');
        }

        // Write beside the target and rename, so the relay never reads a partial
        // file and a failed export leaves the previous snapshot in place.
        // tempnam() creates the file with mode 0600.
        $temporary = @tempnam($directory, '.cohort-');
        if ($temporary === false || dirname($temporary) !== realpath($directory)) {
            if ($temporary !== false) {
                @unlink($temporary);
            }
            throw new SnapshotExportException('The snapshot directory is not writable.');
        }

        try {
            $this->put($temporary, '{"embedding_model":'.$this->json($model).',"patients":[');
            $separator = "\n";
            foreach ($ids->chunk(self::CHUNK) as $chunk) {
                foreach ($this->rows($representation, $chunk->values()->all()) as $row) {
                    $this->put($temporary, $separator.$this->json($row));
                    $separator = ",\n";
                }
            }
            $this->put($temporary, "\n]}\n");
            if (! rename($temporary, $path)) {
                throw new SnapshotExportException('The snapshot could not be moved into place.');
            }
        } finally {
            if (is_file($temporary)) {
                unlink($temporary);
            }
        }
    }

    /**
     * @param  list<int>  $ids
     * @return list<array{embedding: list<float>, age: int|null, conditions: list<string>, genomics: list<string>}>
     */
    private function rows(string $representation, array $ids): array
    {
        $patients = ClinicalPatient::query()
            ->join('patient_fingerprints as pf', 'pf.patient_id', '=', 'patients.id')
            ->whereIn('patients.id', $ids)
            ->select(['patients.id', 'patients.mrn', 'patients.date_of_birth', 'patients.deceased_at'])
            ->selectRaw("pf.{$representation}_vector::text as vector")
            ->with([
                'conditions:id,patient_id,vocabulary,concept_code',
                'genomicVariants:id,patient_id,gene',
                'identifiers:id,patient_id,identifier_value',
            ])
            ->get()
            ->shuffle();

        return $patients->map(function (ClinicalPatient $patient): array {
            $conditions = $this->conditionCodes($patient->conditions);
            $genes = $this->geneSymbols($patient->genomicVariants);
            $this->assertNoIdentifiers($patient, [...$conditions, ...$genes]);

            return [
                'embedding' => $this->vector((string) $patient->getAttribute('vector')),
                'age' => $this->age($patient),
                'conditions' => $conditions,
                'genomics' => $genes,
            ];
        })->values()->all();
    }

    /**
     * @param  Collection<int, Condition>  $conditions
     * @return list<string>
     */
    private function conditionCodes(Collection $conditions): array
    {
        return $conditions
            ->map(function (Condition $condition): ?string {
                $vocabulary = strtoupper(trim((string) $condition->vocabulary));
                $code = strtoupper(trim((string) $condition->concept_code));
                $pattern = self::CODE_PATTERNS[$vocabulary] ?? null;

                return $pattern !== null && preg_match($pattern, $code) === 1 ? "{$vocabulary}:{$code}" : null;
            })
            ->filter()->unique()->sort()->values()->all();
    }

    /**
     * @param  Collection<int, GenomicVariant>  $variants
     * @return list<string>
     */
    private function geneSymbols(Collection $variants): array
    {
        return $variants
            ->map(fn (GenomicVariant $variant): string => strtoupper(trim((string) $variant->gene)))
            ->filter(fn (string $gene): bool => preg_match(self::GENE_PATTERN, $gene) === 1)
            ->unique()->sort()->values()->all();
    }

    /**
     * Catches an identifier keyed into a code or gene field that still fits the
     * expected format. The export stops, because the source data needs fixing.
     *
     * @param  list<string>  $labels
     */
    private function assertNoIdentifiers(ClinicalPatient $patient, array $labels): void
    {
        $identifiers = $patient->identifiers
            ->map(fn (PatientIdentifier $identifier): string => (string) $identifier->identifier_value)
            ->push((string) $patient->mrn)
            ->map(fn (string $value): string => strtoupper(trim($value)))
            ->filter();

        foreach ($labels as $label) {
            $value = str_contains($label, ':') ? explode(':', $label, 2)[1] : $label;
            if ($identifiers->contains($value)) {
                throw new SnapshotExportException(
                    'A patient identifier was found in a condition code or gene field; nothing was exported.'
                );
            }
        }
    }

    private function age(ClinicalPatient $patient): ?int
    {
        if ($patient->date_of_birth === null) {
            return null;
        }
        $age = (int) Carbon::parse($patient->date_of_birth)->diffInYears($patient->deceased_at ?? now());

        return $age < 0 ? null : min($age, self::AGE_TOP_CODE);
    }

    /** @return list<float> */
    private function vector(string $text): array
    {
        $values = json_decode($text, true);
        if (! is_array($values) || count($values) !== self::DIMENSION) {
            throw new SnapshotExportException('A fingerprint vector is malformed; nothing was exported.');
        }

        return array_map(floatval(...), array_values($values));
    }

    private function json(mixed $value): string
    {
        return json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES);
    }

    private function put(string $path, string $content): void
    {
        if (file_put_contents($path, $content, FILE_APPEND) !== strlen($content)) {
            throw new SnapshotExportException('The snapshot could not be written.');
        }
    }
}
