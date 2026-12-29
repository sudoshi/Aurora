<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Separates variants in the latest ClinVar release from ones kept only for the record. */
    public function up(): void
    {
        Schema::table('clinical.clinvar_variants', function (Blueprint $table) {
            $table->boolean('is_current')->default(true);
        });
        Schema::table('clinical.clinvar_sync_log', function (Blueprint $table) {
            $table->integer('variants_skipped')->default(0);
            $table->integer('variants_retired')->default(0);
        });

        // Earlier imports cut alleles to 500 characters, so these may describe another
        // variant. The next full sync restores any that really are 500 long.
        DB::statement('
            UPDATE clinical.clinvar_variants SET is_current = false
            WHERE length(reference_allele) = 500 OR length(alternate_allele) = 500
        ');
    }

    /** Keeps every row. Code from before this migration treats retired rows as current again. */
    public function down(): void
    {
        Schema::table('clinical.clinvar_variants', function (Blueprint $table) {
            $table->dropColumn('is_current');
        });
        Schema::table('clinical.clinvar_sync_log', function (Blueprint $table) {
            $table->dropColumn(['variants_skipped', 'variants_retired']);
        });
    }
};
