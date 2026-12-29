<?php

namespace App\Console\Commands;

use App\Services\Federation\FederationSnapshotExporter;
use App\Services\Federation\SnapshotExportException;
use Illuminate\Console\Command;

class ExportFederationSnapshot extends Command
{
    protected $signature = 'federation:export-snapshot
        {--representation= : Fingerprint vector to export: clinical, genomic or volumetric}
        {--source=* : Patient source_type to include; must also be approved in configuration}
        {--approved-by= : Person approving this export, recorded in the log}';

    protected $description = 'Export a de-identified fingerprint snapshot for the federation relay (disabled by default)';

    public function handle(FederationSnapshotExporter $exporter): int
    {
        try {
            $result = $exporter->export(
                (string) $this->option('representation'),
                array_values(array_unique((array) $this->option('source'))),
                (string) $this->option('approved-by'),
            );
        } catch (SnapshotExportException $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $this->info("Exported {$result['patients']} patients as {$result['embedding_model']} to {$result['path']}");

        return self::SUCCESS;
    }
}
