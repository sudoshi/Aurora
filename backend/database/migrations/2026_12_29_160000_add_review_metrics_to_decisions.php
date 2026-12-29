<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('app.decisions', function (Blueprint $table) {
            $table->jsonb('ai_review_metrics')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('app.decisions', function (Blueprint $table) {
            $table->dropColumn('ai_review_metrics');
        });
    }
};
