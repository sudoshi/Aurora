<?php

namespace App\Console\Commands;

use App\Services\Genomics\ClinVarSyncService;
use Illuminate\Console\Command;

class SyncClinVarCommand extends Command
{
    protected $signature = 'genomics:sync-clinvar
        {--papu-only : No longer supported; the PAPU file does not contain the pathogenic variants}
        {--build=GRCh38 : Genome build; only GRCh38 is available}';

    protected $description = 'Download the full GRCh38 ClinVar VCF (about 181 MB) from NCBI and update the clinvar_variants table';

    public function handle(ClinVarSyncService $service): int
    {
        $papuOnly = (bool) $this->option('papu-only');
        $build = (string) $this->option('build');

        $this->info("Syncing ClinVar for {$build}. This may take several minutes...");

        try {
            $result = $service->sync($papuOnly, $build);

            $this->info('Sync complete');
            $this->table(
                ['Inserted', 'Updated', 'Skipped', 'Retired', 'Log ID'],
                [[$result['inserted'], $result['updated'], $result['skipped'], $result['retired'], $result['log_id']]]
            );
        } catch (\Throwable $e) {
            $this->error('Sync failed: '.$e->getMessage());

            return self::FAILURE;
        }

        return self::SUCCESS;
    }
}
