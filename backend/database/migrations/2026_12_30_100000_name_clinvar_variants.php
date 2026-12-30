<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** ClinVar's own title for a variant, which carries the transcript and protein change. The VCF has only the genomic one. */
    public function up(): void
    {
        Schema::table('clinical.clinvar_variants', function (Blueprint $table) {
            $table->text('name')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('clinical.clinvar_variants', function (Blueprint $table) {
            $table->dropColumn('name');
        });
    }
};
