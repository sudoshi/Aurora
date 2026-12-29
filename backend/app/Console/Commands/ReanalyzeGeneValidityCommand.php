<?php

namespace App\Console\Commands;

use App\Services\Genomics\Reanalysis\ClinGenGdvService;
use App\Services\Genomics\Reanalysis\GeneValidityReanalysisService;
use App\Services\Genomics\Reanalysis\GeneValidityRefreshException;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

class ReanalyzeGeneValidityCommand extends Command
{
    protected $signature = 'genomics:reanalyze-gene-validity';

    protected $description = 'Download current ClinGen Gene-Disease Validity classifications, compare patient genes against them and raise KB-change alerts';

    public function handle(ClinGenGdvService $gdv, GeneValidityReanalysisService $service): int
    {
        if (($reason = $gdv->unavailableReason()) !== null) {
            $this->warn("Gene-validity reanalysis skipped: {$reason}.");

            return self::SUCCESS;
        }

        $this->info('Running gene-disease validity reanalysis against ClinGen…');

        try {
            $alerts = $service->run();
        } catch (GeneValidityRefreshException $e) {
            // A failing exit code is what makes the scheduler report this.
            Log::error('ClinGen gene-validity refresh failed', ['error' => $e->getMessage(), 'cause' => $e->getPrevious()?->getMessage()]);
            $this->error("{$e->getMessage()} No classification was updated and no alert was raised.");

            return self::FAILURE;
        }

        $this->info("Gene-validity reanalysis complete: {$alerts} new KB-change alert(s) raised.");

        return self::SUCCESS;
    }
}
