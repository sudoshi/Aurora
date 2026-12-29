<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('app.discovery_consent_events', function (Blueprint $table) {
            $table->id();
            // Restricted, so that deleting a patient cannot erase the record.
            $table->foreignId('patient_id')->constrained('clinical.patients')->restrictOnDelete();
            $table->string('channel', 16);
            $table->string('action', 16);
            $table->string('document_version', 100)->nullable();
            $table->timestamp('expires_at')->nullable();
            // Not a foreign key: the record must outlive the staff account.
            $table->unsignedBigInteger('recorded_by');
            $table->string('recorded_by_email');
            $table->timestamp('recorded_at');
            $table->index(['channel', 'patient_id', 'id']);
        });

        DB::statement("ALTER TABLE app.discovery_consent_events
            ADD CONSTRAINT discovery_consent_channel CHECK (channel IN ('beacon', 'mme')),
            ADD CONSTRAINT discovery_consent_action CHECK (
                (action = 'grant' AND document_version IS NOT NULL AND expires_at IS NOT NULL AND expires_at > recorded_at)
                OR (action = 'withdraw' AND expires_at IS NULL)
            )");

        // OR REPLACE because migrate:fresh drops tables but leaves functions behind.
        DB::unprepared(<<<'SQL'
            CREATE OR REPLACE FUNCTION app.reject_discovery_consent_change() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                RAISE EXCEPTION 'discovery_consent_events is append-only; record a new event instead';
            END;
            $$;
            CREATE TRIGGER discovery_consent_append_only
                BEFORE UPDATE OR DELETE ON app.discovery_consent_events
                FOR EACH ROW EXECUTE FUNCTION app.reject_discovery_consent_change();
            SQL);
    }

    public function down(): void
    {
        if (DB::table('app.discovery_consent_events')->exists()) {
            throw new RuntimeException('discovery_consent_events holds consent records. Export and remove them deliberately before rolling back.');
        }
        Schema::drop('app.discovery_consent_events');
        DB::statement('DROP FUNCTION IF EXISTS app.reject_discovery_consent_change()');
    }
};
