<?php

namespace App\Services\Genomics\Reanalysis;

use App\Models\Clinical\ClinGenGeneValidity;
use App\Models\Clinical\GenomicVariant;
use App\Models\Clinical\KbChangeAlert;
use App\Models\PatientTask;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Compares each patient gene's CURRENT ClinGen Gene-Disease Validity classification
 * against its stored baseline; on a qualifying transition, creates a deduplicated
 * KB-change alert + an MDT task per affected patient, then advances the baseline.
 * Non-device CDS: it alerts, a human decides.
 */
class GeneValidityReanalysisService
{
    public function __construct(private ClinGenGdvService $gdv) {}

    /**
     * Downloads current curations first; if that fails, nothing is compared or changed.
     *
     * @throws GeneValidityRefreshException
     */
    public function run(): int
    {
        $curations = $this->currentByGene($this->gdv->refresh());
        $alerts = 0;

        $genes = GenomicVariant::whereNotNull('patient_id')
            ->whereNotNull('gene')
            ->distinct()
            ->pluck('gene');

        foreach ($genes as $gene) {
            foreach ($curations[strtoupper($gene)] ?? [] as $curation) {
                $alerts += $this->evaluateCuration($gene, $curation);
            }
        }

        return $alerts;
    }

    /**
     * One curation per gene and disease, which is all the baseline table can hold.
     * ClinGen may list a pair more than once: comparing each row in turn against one
     * baseline would report a change on every run. The latest curation of each mode
     * of inheritance counts, and the strongest of those represents the pair.
     *
     * @param  list<array<string, string>>  $rows
     * @return array<string, list<array<string, string>>>
     */
    private function currentByGene(array $rows): array
    {
        return collect($rows)
            ->sortByDesc('classification_date')
            ->unique(fn (array $row) => implode('|', [strtoupper($row['gene_symbol']), $row['disease_label'], $row['moi']]))
            ->sortByDesc(fn (array $row) => GeneValidityClassification::rank($row['classification']))
            ->unique(fn (array $row) => strtoupper($row['gene_symbol']).'|'.$row['disease_label'])
            ->groupBy(fn (array $row) => strtoupper($row['gene_symbol']))
            ->map(fn ($group) => $group->values()->all())
            ->all();
    }

    /**
     * @param  array<string, string>  $curation
     */
    private function evaluateCuration(string $gene, array $curation): int
    {
        $diseaseLabel = $curation['disease_label'];

        $existing = ClinGenGeneValidity::where([
            'gene_symbol' => $gene,
            'disease_label' => $diseaseLabel,
        ])->first();

        $baseline = $existing?->baseline_classification;

        // Parse ISO date; store null on failure
        $classificationDate = null;
        try {
            $rawDate = $curation['classification_date'] ?? null;
            if ($rawDate !== null && $rawDate !== '') {
                $classificationDate = Carbon::parse($rawDate);
            }
        } catch (\Throwable $e) {
            Log::warning('GeneValidityReanalysisService: failed to parse classification_date', [
                'gene' => $gene,
                'raw' => $curation['classification_date'] ?? null,
                'error' => $e->getMessage(),
            ]);
        }

        $updatePayload = [
            'classification' => $curation['classification'],
            'disease_id' => $curation['disease_id'] ?? null,
            'moi' => $curation['moi'] ?? null,
            'classification_date' => $classificationDate,
            'report_url' => $curation['report_url'] ?? null,
            'last_checked_at' => now(),
        ];

        // First observation — set baseline to current classification and never alert
        if ($existing === null || $baseline === null) {
            $updatePayload['baseline_classification'] = $curation['classification'];
            ClinGenGeneValidity::updateOrCreate(
                ['gene_symbol' => $gene, 'disease_label' => $diseaseLabel],
                $updatePayload
            );

            return 0;
        }

        // Upsert without advancing baseline yet
        ClinGenGeneValidity::updateOrCreate(
            ['gene_symbol' => $gene, 'disease_label' => $diseaseLabel],
            $updatePayload
        );

        $severity = GeneValidityClassification::severity($baseline, $curation['classification']);

        if ($severity === null) {
            // No actionable change — advance baseline
            ClinGenGeneValidity::where([
                'gene_symbol' => $gene,
                'disease_label' => $diseaseLabel,
            ])->update(['baseline_classification' => $curation['classification']]);

            return 0;
        }

        // Qualifying change — raise an alert per affected patient
        $newAlerts = 0;

        $variantsByPatient = GenomicVariant::where('gene', $gene)
            ->whereNotNull('patient_id')
            ->get()
            ->groupBy('patient_id');

        foreach ($variantsByPatient as $patientId => $variants) {
            $variant = $variants->first();

            $deltaHash = hash('sha256', implode('|', [
                $gene,
                $diseaseLabel,
                $baseline,
                $curation['classification'],
                $patientId,
                // Without the date, a change that recurs after being reversed is never reported.
                $curation['classification_date'],
            ]));

            if (KbChangeAlert::where('delta_hash', $deltaHash)->exists()) {
                continue;
            }

            $actorId = User::query()->value('id');

            DB::transaction(function () use (
                $gene, $curation, $diseaseLabel, $baseline, $severity,
                $variant, $patientId, $deltaHash, $actorId, &$newAlerts
            ) {
                $task = PatientTask::create([
                    'patient_id' => $patientId,
                    'created_by' => $actorId,
                    'domain' => 'genomic',
                    'record_ref' => 'genomic:'.$variant->id,
                    'title' => sprintf(
                        'Re-review %s — ClinGen validity %s → %s',
                        $gene,
                        $baseline,
                        $curation['classification']
                    ),
                    'description' => sprintf(
                        'ClinGen reclassified the gene-disease relationship for %s / %s from "%s" to "%s". '
                        .'Variants in this gene for this patient may require re-review for diagnostic impact.',
                        $gene,
                        $diseaseLabel,
                        $baseline,
                        $curation['classification']
                    ),
                    'priority' => $severity === 'high' ? 'high' : 'normal',
                    'status' => 'pending',
                ]);

                KbChangeAlert::create([
                    'genomic_variant_id' => $variant->id,
                    'patient_id' => $patientId,
                    'source' => 'clingen_gdv',
                    'clinvar_variation_id' => null,
                    'from_bucket' => $baseline,
                    'to_bucket' => $curation['classification'],
                    'from_stars' => GeneValidityClassification::rank($baseline),
                    'to_stars' => GeneValidityClassification::rank($curation['classification']),
                    'severity' => $severity,
                    'evidence' => [
                        'gene' => $gene,
                        'disease' => $diseaseLabel,
                        'mondo' => $curation['disease_id'] ?? null,
                        'moi' => $curation['moi'] ?? null,
                        'classification' => $curation['classification'],
                        'baseline_classification' => $baseline,
                        'report_url' => $curation['report_url'] ?? null,
                    ],
                    'delta_hash' => $deltaHash,
                    'status' => 'new',
                    'task_id' => $task->id,
                ]);

                $newAlerts++;
            });
        }

        // Advance baseline once after all patients have been processed for this curation
        ClinGenGeneValidity::where([
            'gene_symbol' => $gene,
            'disease_label' => $diseaseLabel,
        ])->update(['baseline_classification' => $curation['classification']]);

        return $newAlerts;
    }
}
