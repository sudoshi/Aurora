<?php

use App\Models\Clinical\GenomicVariant;
use App\Models\Commons\Attachment;
use App\Models\Commons\Channel;
use App\Models\Commons\ChannelMember;
use App\Models\Commons\Message;
use App\Models\User;
use Illuminate\Support\Facades\DB;

it('has the indexes that support variant, message, visit and wiki lookups', function () {
    $names = DB::table('pg_indexes')->whereIn('schemaname', ['app', 'clinical'])->pluck('indexname')->all();
    expect($names)->toContain('idx_variants_upload_page', 'idx_variants_gene_exact', 'idx_channel_message_page', 'idx_notes_visit', 'idx_wiki_revision_article');
});

it('uses a case-insensitive exact gene filter without treating underscores or percents as wildcards', function () {
    $this->actingAs(User::factory()->create(), 'sanctum');
    GenomicVariant::factory()->create(['gene' => 'BRAF']);
    GenomicVariant::factory()->create(['gene' => 'BRCA1']);
    $this->getJson('/api/genomics/variants?gene=braf')->assertOk()->assertJsonCount(1, 'data');
    $this->getJson('/api/genomics/variants?gene=BR%25')->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/genomics/variants?gene=B_AF')->assertOk()->assertJsonCount(0, 'data');
});

it('bounds the size of the diagnostic worklist', function () {
    $this->actingAs(User::factory()->create(), 'sanctum');
    $this->getJson('/api/odysseys?per_page=101')->assertUnprocessable();
    $this->getJson('/api/odysseys?per_page=0')->assertUnprocessable();
    $this->getJson('/api/odysseys?per_page=100')->assertOk();
});

it('pages a thread without gaps, deleted bodies or cross-channel rows and returns reply attachments', function () {
    $user = User::factory()->create();
    $this->actingAs($user, 'sanctum');
    $channel = Channel::factory()->private()->create(['created_by' => $user->id]);
    ChannelMember::factory()->create(['channel_id' => $channel->id, 'user_id' => $user->id]);
    $root = Message::factory()->create(['channel_id' => $channel->id]);
    $attributes = ['channel_id' => $channel->id, 'parent_id' => $root->id];
    $first = Message::factory()->create($attributes);
    Message::factory()->create([...$attributes, 'body' => 'removed text', 'deleted_at' => now()]);
    $second = Message::factory()->create([...$attributes, 'parent_id' => $first->id]);
    $third = Message::factory()->create($attributes);
    Message::factory()->create(['channel_id' => Channel::factory()->create()->id, 'parent_id' => $root->id]);
    Attachment::create(['message_id' => $third->id, 'user_id' => $user->id, 'original_name' => 'notes.txt', 'stored_path' => 'notes.txt', 'mime_type' => 'text/plain', 'size_bytes' => 1]);
    $url = "/api/commons/channels/{$channel->slug}/messages/{$root->id}/replies";
    $this->getJson($url.'?per_page=2')->assertOk()->assertJsonCount(2, 'data')
        ->assertJsonPath('data.0.id', $second->id)->assertJsonPath('data.1.id', $third->id)
        ->assertJsonPath('data.1.attachments.0.original_name', 'notes.txt')
        ->assertJsonPath('meta.has_more', true)->assertJsonPath('meta.next_before_id', $second->id);
    $this->getJson($url.'?per_page=2&before_id='.$second->id)->assertOk()
        ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $first->id)
        ->assertJsonPath('meta.has_more', false)->assertJsonPath('meta.next_before_id', null);
    $this->getJson($url.'?per_page=200')->assertUnprocessable();
    $root->update(['deleted_at' => now()]);
    $this->getJson($url)->assertNotFound();
});
