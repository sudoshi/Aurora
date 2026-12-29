<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /** These indexes match the equality filters and cursor order used in the API. */
    public function up(): void
    {
        DB::statement('CREATE INDEX idx_variants_upload_page ON clinical.genomic_variants (source_type, source_id, id DESC)');
        DB::statement('CREATE INDEX idx_variants_gene_exact ON clinical.genomic_variants (lower(gene))');
        DB::statement('CREATE INDEX idx_channel_message_page ON app.commons_messages (channel_id, id DESC) WHERE parent_id IS NULL AND deleted_at IS NULL');
        DB::statement('CREATE INDEX idx_notes_visit ON clinical.clinical_notes (visit_id) WHERE visit_id IS NOT NULL');
        DB::statement('CREATE INDEX idx_wiki_revision_article ON app.commons_wiki_revisions (article_id)');
    }

    public function down(): void
    {
        DB::statement('DROP INDEX IF EXISTS app.idx_wiki_revision_article');
        DB::statement('DROP INDEX IF EXISTS clinical.idx_notes_visit');
        DB::statement('DROP INDEX IF EXISTS app.idx_channel_message_page');
        DB::statement('DROP INDEX IF EXISTS clinical.idx_variants_gene_exact');
        DB::statement('DROP INDEX IF EXISTS clinical.idx_variants_upload_page');
    }
};
