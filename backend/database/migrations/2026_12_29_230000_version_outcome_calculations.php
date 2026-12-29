<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Older scores were inferred from measurements even without an assessment.
        // Keep them for provenance only. Manual ratings remain independent.
        Schema::table('clinical.outcome_trajectories', function (Blueprint $table) {
            $table->string('calculation_version', 32)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('clinical.outcome_trajectories', function (Blueprint $table) {
            $table->dropColumn('calculation_version');
        });
    }
};
