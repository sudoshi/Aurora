<?php

namespace App\Console\Commands;

use App\Models\Clinical\ClinVarSyncLog;
use App\Services\Genomics\ClinVarAnnotationService;
use App\Services\Genomics\ClinVarSyncService;
use App\Services\Genomics\OncoKbService;
use Illuminate\Console\Command;

class RefreshEvidenceCommand extends Command
{
    protected $signature = 'genomics:refresh-evidence {--force : Skip cadence checks}';

    protected $description = 'Refresh all genomics evidence sources (ClinVar + OncoKB)';

    public function handle(
        ClinVarSyncService $clinvar,
        ClinVarAnnotationService $annotator,
        OncoKbService $oncokb,
    ): int {
        if (config('beta.synthetic')) {
            $this->warn('Evidence refresh skipped: this is a synthetic environment, which makes no external requests.');

            return self::SUCCESS;
        }

        $this->info('Starting evidence refresh...');
        $failed = false;

        // 1. ClinVar sync (weekly cadence)
        $lastSync = ClinVarSyncLog::where('status', 'completed')
            ->where('genome_build', ClinVarSyncService::BUILD)
            ->where('papu_only', false)
            ->max('finished_at');

        // A sync finishes after its run starts, so a full 7 days would skip every other weekly run.
        if ($this->option('force') || $lastSync === null || now()->subDays(6)->gte($lastSync)) {
            $this->info('Syncing ClinVar variants...');
            try {
                $result = $clinvar->sync();
                $this->info("ClinVar: {$result['inserted']} inserted, {$result['updated']} updated, {$result['skipped']} skipped, {$result['retired']} retired");
            } catch (\Throwable $e) {
                $failed = true;
                $this->error("ClinVar sync failed: {$e->getMessage()}");
            }
        } else {
            $this->info("ClinVar sync skipped — last synced {$lastSync}");
        }

        // 2. OncoKB sync
        $this->info('Syncing OncoKB annotations...');
        $oncoResult = $oncokb->syncInteractions();
        if (isset($oncoResult['skipped'])) {
            $this->warn("OncoKB skipped: {$oncoResult['skipped']}");
        } else {
            $this->info("OncoKB: {$oncoResult['synced']} genes synced, {$oncoResult['errors']} errors");
        }

        // 3. Re-annotate patient variants with updated ClinVar data
        $this->info('Re-annotating patient variants with updated ClinVar data...');
        try {
            $annotationResult = $annotator->annotateAll();
            $this->info("ClinVar annotation: {$annotationResult['annotated']} updated, {$annotationResult['skipped']} skipped");
        } catch (\Throwable $e) {
            $failed = true;
            $this->error("ClinVar annotation failed: {$e->getMessage()}");
        }

        if ($failed) {
            // A failing exit code is what makes the scheduler report this.
            $this->error('Evidence refresh finished with failures.');

            return self::FAILURE;
        }

        $this->info('Evidence refresh complete.');

        return self::SUCCESS;
    }
}
