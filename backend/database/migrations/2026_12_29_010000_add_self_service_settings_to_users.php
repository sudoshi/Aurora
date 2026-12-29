<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('app.users', function (Blueprint $table) {
            $table->string('job_title')->nullable();
            $table->string('department')->nullable();
            $table->string('organization')->nullable();
            $table->text('bio')->nullable();
            $table->jsonb('notification_settings')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('app.users', function (Blueprint $table) {
            $table->dropColumn(['job_title', 'department', 'organization', 'bio', 'notification_settings']);
        });
    }
};
