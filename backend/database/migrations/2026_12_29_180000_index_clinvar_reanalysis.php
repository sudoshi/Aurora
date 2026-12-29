<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    // PostgreSQL requires a separate transaction for CREATE INDEX CONCURRENTLY.
    public $withinTransaction = false;

    public function up(): void
    {
        DB::statement('CREATE INDEX CONCURRENTLY idx_clinvar_build_variation
            ON clinical.clinvar_variants (genome_build, variation_id)');
    }

    public function down(): void
    {
        DB::statement('DROP INDEX CONCURRENTLY IF EXISTS clinical.idx_clinvar_build_variation');
    }
};
