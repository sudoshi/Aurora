<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('app.discovery_disclosures', function (Blueprint $table) {
            $table->id();
            // Ties an outgoing request to its outcome, and the cases in one incoming answer together.
            $table->uuid('exchange_id');
            $table->string('channel', 16);
            $table->string('direction', 16);
            $table->string('event', 16);
            // Restricted: a peer or patient cannot be deleted while the log refers to them.
            $table->foreignId('peer_id')->nullable()->constrained('app.mme_peers')->restrictOnDelete();
            $table->foreignId('patient_id')->nullable()->constrained('clinical.patients')->restrictOnDelete();
            // Not a foreign key: the record must outlive the odyssey.
            $table->unsignedBigInteger('odyssey_id')->nullable();
            $table->timestamp('occurred_at');
            $table->index(['patient_id', 'id']);
            $table->index('peer_id');
        });

        // The shapes also keep patients out of Beacon rows.
        DB::statement("ALTER TABLE app.discovery_disclosures
            ADD CONSTRAINT discovery_disclosure_shape CHECK (
                (channel = 'mme' AND direction = 'outbound' AND event IN ('sending', 'delivered', 'refused', 'unconfirmed')
                    AND peer_id IS NOT NULL AND patient_id IS NOT NULL AND odyssey_id IS NOT NULL)
                OR (channel = 'mme' AND direction = 'inbound' AND event = 'returned'
                    AND peer_id IS NOT NULL AND patient_id IS NOT NULL AND odyssey_id IS NOT NULL)
                OR (channel = 'mme' AND direction = 'inbound' AND event = 'no_match'
                    AND peer_id IS NOT NULL AND patient_id IS NULL AND odyssey_id IS NULL)
                OR (channel = 'beacon' AND direction = 'inbound' AND event IN ('answered_yes', 'answered_no')
                    AND peer_id IS NULL AND patient_id IS NULL AND odyssey_id IS NULL)
            )");

        // One start and one outcome per outgoing request, and one row per case in an answer.
        DB::statement("CREATE UNIQUE INDEX discovery_disclosure_once ON app.discovery_disclosures
            (exchange_id, coalesce(odyssey_id, 0), (event IN ('delivered', 'refused', 'unconfirmed')))");

        DB::unprepared(<<<'SQL'
            CREATE OR REPLACE FUNCTION app.reject_discovery_disclosure_change() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                RAISE EXCEPTION 'discovery_disclosures is append-only';
            END;
            $$;
            CREATE TRIGGER discovery_disclosure_append_only
                BEFORE UPDATE OR DELETE ON app.discovery_disclosures
                FOR EACH ROW EXECUTE FUNCTION app.reject_discovery_disclosure_change();
            SQL);
    }

    public function down(): void
    {
        if (DB::table('app.discovery_disclosures')->exists()) {
            throw new RuntimeException('discovery_disclosures holds disclosure records. Export and remove them deliberately before rolling back.');
        }
        Schema::drop('app.discovery_disclosures');
        DB::statement('DROP FUNCTION IF EXISTS app.reject_discovery_disclosure_change()');
    }
};
