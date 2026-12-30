<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Nullable: nobody recorded who added the existing events, so only administrators can change them.
        Schema::table('dev.events', function (Blueprint $table) {
            $table->foreignId('created_by')->nullable()->constrained('app.users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('dev.events', function (Blueprint $table) {
            $table->dropConstrainedForeignId('created_by');
        });
    }
};
