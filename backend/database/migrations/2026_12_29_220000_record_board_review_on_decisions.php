<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('app.decisions', function (Blueprint $table) {
            $table->jsonb('board_review')->nullable();
        });
    }

    public function down(): void
    {
        if (DB::table('app.decisions')->whereNotNull('board_review')->exists()) {
            throw new RuntimeException('Cannot remove recorded board reviews. Retain the column when reverting application code.');
        }
        Schema::table('app.decisions', function (Blueprint $table) {
            $table->dropColumn('board_review');
        });
    }
};
