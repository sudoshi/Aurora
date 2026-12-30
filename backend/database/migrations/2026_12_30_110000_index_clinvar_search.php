<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    // PostgreSQL requires a separate transaction for CREATE INDEX CONCURRENTLY.
    public $withinTransaction = false;

    /** A full release has 4.6 million rows, and reading them all takes seconds. The search must use the same expressions. */
    public function up(): void
    {
        DB::statement('CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public');
        DB::statement("CREATE INDEX CONCURRENTLY idx_clinvar_search ON clinical.clinvar_variants USING gin ((
            coalesce(gene_symbol, '') || ' ' || coalesce(name, '') || ' ' || coalesce(hgvs, '') || ' ' ||
            coalesce(disease_name, '') || ' VCV' || coalesce(variation_id, '') || ' ' || coalesce(rs_id, '')
        ) public.gin_trgm_ops)");
        DB::statement('CREATE INDEX CONCURRENTLY idx_clinvar_gene_prefix
            ON clinical.clinvar_variants (upper(gene_symbol) text_pattern_ops)');
        // The order results are listed in, so a broad filter need not sort millions of rows.
        DB::statement('CREATE INDEX CONCURRENTLY idx_clinvar_listing
            ON clinical.clinvar_variants (gene_symbol, is_pathogenic DESC, id) WHERE is_current');
    }

    public function down(): void
    {
        DB::statement('DROP INDEX CONCURRENTLY IF EXISTS clinical.idx_clinvar_listing');
        DB::statement('DROP INDEX CONCURRENTLY IF EXISTS clinical.idx_clinvar_gene_prefix');
        DB::statement('DROP INDEX CONCURRENTLY IF EXISTS clinical.idx_clinvar_search');
    }
};
