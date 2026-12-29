<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    private const COLUMNS = [
        'clinical.genomic_uploads' => 'genome_build',
        'clinical.genomic_upload_variants' => 'genome_build',
        'clinical.variant_canonical_ids' => 'assembly',
    ];

    /** A build that was never stated must be storable as unknown, not defaulted to GRCh38. */
    public function up(): void
    {
        foreach (self::COLUMNS as $table => $column) {
            DB::statement("ALTER TABLE {$table} ALTER COLUMN {$column} DROP DEFAULT");
            DB::statement("ALTER TABLE {$table} ALTER COLUMN {$column} DROP NOT NULL");
        }
    }

    /**
     * Restores only the default. NOT NULL is left off, because reinstating it
     * would mean inventing a build for every unknown row.
     */
    public function down(): void
    {
        foreach (self::COLUMNS as $table => $column) {
            DB::statement("ALTER TABLE {$table} ALTER COLUMN {$column} SET DEFAULT 'GRCh38'");
        }
    }
};
