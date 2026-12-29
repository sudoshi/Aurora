<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    // Existing rows remain available until the next successful reference refresh.
    public function up(): void
    {
        Schema::table('clinical.clinvar_variants', function (Blueprint $table) {
            $table->bigInteger('last_sync_id')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('clinical.clinvar_variants', function (Blueprint $table) {
            $table->dropColumn('last_sync_id');
        });
    }
};
