<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Records which assembly a variant's coordinates belong to, and widens the
     * columns that were narrower than the staging and ClinVar columns feeding them.
     */
    public function up(): void
    {
        Schema::table('clinical.genomic_variants', function (Blueprint $table) {
            $table->string('genome_build', 20)->nullable();
            $table->string('variant', 500)->nullable()->change();
            $table->string('variant_type', 50)->nullable()->change();
            $table->string('chromosome', 20)->nullable()->change();
            $table->string('ref_allele', 500)->nullable()->change();
            $table->string('alt_allele', 500)->nullable()->change();
            $table->string('clinical_significance', 200)->nullable()->change();
        });

        // Only builds that were certainly chosen are copied. 'GRCh38' was the upload
        // column's default, so on existing rows it does not prove anyone confirmed it.
        DB::statement("
            UPDATE clinical.genomic_variants gv
            SET genome_build = CASE lower(gu.genome_build)
                WHEN 'hg19' THEN 'GRCh37' WHEN 'grch37' THEN 'GRCh37'
                WHEN 'hg38' THEN 'GRCh38'
            END
            FROM clinical.genomic_uploads gu
            WHERE gv.source_type = 'upload' AND gv.source_id = gu.id::text
        ");
    }

    /** The widened columns stay wide: narrowing them could truncate clinical data. */
    public function down(): void
    {
        Schema::table('clinical.genomic_variants', function (Blueprint $table) {
            $table->dropColumn('genome_build');
        });
    }
};
