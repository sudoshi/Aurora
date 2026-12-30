<?php

use App\Models\CaseDiscussion;
use App\Models\CaseTeamMember;
use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\GenomicUpload;
use App\Models\Clinical\GenomicUploadVariant;
use App\Models\ClinicalCase;
use App\Models\Commons\Channel;
use App\Models\Commons\ChannelMember;
use App\Models\Commons\Notification;
use App\Models\Decision;
use App\Models\DiscussionAttachment;
use App\Models\User;
use App\Models\UserAuditLog;
use Database\Seeders\SuperuserSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    $this->owner = User::factory()->create(['name' => 'Rowan Hale']);
    $this->mate = User::factory()->create(['name' => 'Imani Okafor']);
    $this->case = ClinicalCase::factory()->create([
        'created_by' => $this->owner->id, 'status' => 'active', 'title' => 'Zebrafish review',
        'patient_id' => ClinicalPatient::factory()->create()->id,
    ]);
    CaseTeamMember::create(['case_id' => $this->case->id, 'user_id' => $this->mate->id, 'role' => 'reviewer', 'invited_at' => now()]);
    $this->actingAs($this->owner, 'sanctum');
});

function commonsChannel(User $owner, array $members = [], array $attributes = []): Channel
{
    $channel = Channel::create($attributes + [
        'name' => 'Gap check', 'slug' => 'gap-check', 'type' => 'topic', 'visibility' => 'private', 'created_by' => $owner->id,
    ]);
    ChannelMember::create(['channel_id' => $channel->id, 'user_id' => $owner->id, 'role' => 'owner']);
    foreach ($members as $id => $preference) {
        ChannelMember::create(['channel_id' => $channel->id, 'user_id' => $id, 'role' => 'member', 'notification_preference' => $preference]);
    }

    return $channel;
}

// ── Cases ──────────────────────────────────────────────────────────────

it('lists archived cases on request and restores one', function () {
    $this->deleteJson("/api/cases/{$this->case->id}")->assertSuccessful();
    $this->getJson('/api/cases')->assertOk()->assertJsonMissing(['title' => 'Zebrafish review']);
    $this->getJson('/api/cases?status=archived')->assertOk()
        ->assertJsonPath('data.0.id', $this->case->id)->assertJsonPath('data.0.can_restore', true);

    $this->actingAs($this->mate, 'sanctum');
    $this->getJson('/api/cases?status=archived')->assertOk()->assertJsonPath('data.0.can_restore', false);
    $this->postJson("/api/cases/{$this->case->id}/restore")->assertForbidden();
    $this->actingAs(User::factory()->create(), 'sanctum');
    $this->getJson('/api/cases?status=archived')->assertOk()->assertJsonCount(0, 'data');

    $this->actingAs($this->owner, 'sanctum');
    $this->postJson("/api/cases/{$this->case->id}/restore")->assertOk()
        ->assertJsonPath('data.status', 'active')->assertJsonPath('data.closed_at', null);
    $this->getJson("/api/cases/{$this->case->id}")->assertOk();
    $this->postJson("/api/cases/{$this->case->id}/restore")->assertUnprocessable();
});

it('changes only the status of a closed case', function () {
    $this->case->update(['status' => 'closed', 'closed_at' => now()]);
    $url = "/api/cases/{$this->case->id}";
    $this->putJson($url, ['title' => 'Rewritten'])->assertUnprocessable();
    $this->putJson($url, ['status' => 'active', 'title' => 'Rewritten'])->assertUnprocessable();
    $this->putJson($url, ['status' => 'active'])->assertOk();
    $this->putJson($url, ['title' => 'Rewritten'])->assertOk();
    expect($this->case->fresh()->title)->toBe('Rewritten');
});

// ── Discussion attachments ─────────────────────────────────────────────

it('attaches a file to the author\'s own comment and serves it to the case team only', function () {
    Storage::fake('local');
    $comment = CaseDiscussion::create(['case_id' => $this->case->id, 'user_id' => $this->owner->id, 'content' => 'See the scan report']);
    $url = "/api/discussions/{$comment->id}/attachments";
    $id = $this->postJson($url, ['file' => UploadedFile::fake()->create('report.pdf', 20, 'application/pdf')])
        ->assertCreated()->assertJsonMissingPath('data.filepath')->json('data.id');
    $this->postJson($url, ['file' => UploadedFile::fake()->create('page.html', 2, 'text/html')])->assertUnprocessable();
    $this->postJson($url, ['file' => UploadedFile::fake()->create('big.pdf', 10241, 'application/pdf')])->assertUnprocessable();
    $this->getJson("/api/cases/{$this->case->id}/discussions")->assertOk()->assertJsonFragment(['filename' => 'report.pdf']);

    $this->actingAs($this->mate, 'sanctum');
    $this->get("/api/discussion-attachments/{$id}/download")->assertOk()
        ->assertDownload('report.pdf')->assertHeader('X-Content-Type-Options', 'nosniff');
    $this->postJson($url, ['file' => UploadedFile::fake()->create('mine.pdf', 2, 'application/pdf')])->assertForbidden();

    $this->actingAs(User::factory()->create(), 'sanctum');
    $this->getJson("/api/discussion-attachments/{$id}/download")->assertForbidden();
    $this->postJson($url, ['file' => UploadedFile::fake()->create('x.pdf', 2, 'application/pdf')])->assertForbidden();

    Storage::disk('local')->delete(DiscussionAttachment::findOrFail($id)->filepath);
    $this->actingAs($this->owner, 'sanctum');
    $this->getJson("/api/discussion-attachments/{$id}/download")->assertNotFound();
});

// ── Decisions ──────────────────────────────────────────────────────────

it('keeps an observer from voting on or editing a decision', function () {
    $decision = Decision::create([
        'case_id' => $this->case->id, 'proposed_by' => $this->owner->id,
        'decision_type' => 'other', 'recommendation' => 'Repeat imaging', 'status' => 'proposed',
    ]);
    $observer = User::factory()->create();
    CaseTeamMember::create(['case_id' => $this->case->id, 'user_id' => $observer->id, 'role' => 'observer', 'invited_at' => now()]);
    $this->actingAs($observer, 'sanctum');
    $this->postJson("/api/cases/{$this->case->id}/decisions", ['decision_type' => 'other', 'recommendation' => 'Mine'])->assertForbidden();
    $this->getJson('/api/workspace/overview')->assertOk()->assertJsonPath('data.counts.needs_my_vote', 0);
    $this->postJson("/api/decisions/{$decision->id}/vote", ['vote' => 'agree'])->assertForbidden();
    $this->patchJson("/api/decisions/{$decision->id}", ['recommendation' => 'Changed'])->assertForbidden();
    $this->postJson("/api/decisions/{$decision->id}/finalize")->assertForbidden();
    $this->actingAs($this->mate, 'sanctum');
    $this->getJson('/api/workspace/overview')->assertJsonPath('data.counts.needs_my_vote', 1);
    $this->postJson("/api/decisions/{$decision->id}/vote", ['vote' => 'agree'])->assertOk();
});

// ── People and object search ───────────────────────────────────────────

it('finds active colleagues by name and returns nothing but their names', function () {
    User::factory()->create(['name' => 'Imani Inactive', 'is_active' => false]);
    $this->getJson('/api/people?q=imani')->assertOk()
        ->assertExactJson(['success' => true, 'message' => 'Success', 'data' => [['id' => $this->mate->id, 'name' => 'Imani Okafor']]]);
    $this->getJson('/api/people?q=rowan')->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/people?q=%25%25')->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/people?q=i')->assertUnprocessable();
});

it('searches the cases a person can open and visible patients for the reference picker', function () {
    $names = fn (string $query) => collect($this->getJson("/api/commons/objects/search?{$query}")->assertOk()->json('data'))->pluck('name');
    expect($names('q=zebrafish'))->toContain('Zebrafish review');
    $mrn = $this->case->patient->mrn;
    expect($this->getJson('/api/commons/objects/search?type=patient&q='.urlencode($mrn))->json('data.0.id'))->toBe($this->case->patient_id);
    $this->actingAs(User::factory()->create(), 'sanctum');
    expect($names('q=zebrafish'))->toBeEmpty();
});

// ── Channels and notifications ─────────────────────────────────────────

it('lists archived channels and lets their managers restore them', function () {
    $channel = commonsChannel($this->owner, [$this->mate->id => 'mentions']);
    $this->postJson('/api/commons/channels/gap-check/archive')->assertOk();
    $find = fn (string $query) => collect($this->getJson("/api/commons/channels{$query}")->assertOk()->json('data'))->firstWhere('slug', 'gap-check');
    expect($find(''))->toBeNull()->and($find('?archived=1')['can_restore'])->toBeTrue();

    $this->actingAs($this->mate, 'sanctum');
    expect($find('?archived=1')['can_restore'])->toBeFalse();
    $this->postJson('/api/commons/channels/gap-check/restore')->assertForbidden();
    $this->actingAs(User::factory()->create(), 'sanctum');
    expect($find('?archived=1'))->toBeNull();

    $this->actingAs($this->owner, 'sanctum');
    $this->postJson('/api/commons/channels/gap-check/restore')->assertOk();
    expect($channel->fresh()->archived_at)->toBeNull()->and($find(''))->not->toBeNull();
});

it('notifies each member once according to their preference', function () {
    [$all, $none, $quiet, $outsider] = User::factory()->count(4)->create()->all();
    commonsChannel($this->owner, [$this->mate->id => 'mentions', $all->id => 'all', $none->id => 'none', $quiet->id => 'mentions']);
    $body = "@[{$this->mate->id}:Imani Okafor] @[{$none->id}:None] @[{$outsider->id}:Out] @[{$this->owner->id}:Me] please read";
    $parent = $this->postJson('/api/commons/channels/gap-check/messages', ['body' => $body])->assertCreated()->json('data.id');

    expect(Notification::where('message_id', $parent)->pluck('type', 'user_id')->all())
        ->toEqual([$this->mate->id => 'mention', $all->id => 'channel_message']);
    expect(Notification::where('type', 'mention')->value('body'))->toStartWith('@Imani Okafor')
        ->and(Notification::where('type', 'mention')->value('title'))->toBe('Rowan Hale mentioned you');

    $this->actingAs($this->mate, 'sanctum');
    $reply = $this->postJson('/api/commons/channels/gap-check/messages', ['body' => "@[{$this->owner->id}:Rowan Hale] done", 'parent_id' => $parent])
        ->assertCreated()->json('data.id');
    expect(Notification::where('message_id', $reply)->where('user_id', $this->owner->id)->pluck('type')->all())->toBe(['thread_reply']);
});

it('notifies the other person of a direct message', function () {
    $slug = $this->postJson('/api/commons/dm', ['user_id' => $this->mate->id])->assertSuccessful()->json('data.slug');
    $this->postJson("/api/commons/channels/{$slug}/messages", ['body' => 'Free at noon?'])->assertCreated();
    expect(Notification::pluck('type', 'user_id')->all())->toBe([$this->mate->id => 'dm']);
});

it('notifies the reviewer of a request and the requester of the outcome', function () {
    commonsChannel($this->owner, [$this->mate->id => 'mentions']);
    $message = $this->postJson('/api/commons/channels/gap-check/messages', ['body' => 'Draft plan'])->json('data.id');
    $review = $this->postJson('/api/commons/channels/gap-check/reviews', ['message_id' => $message, 'reviewer_id' => $this->mate->id])
        ->assertCreated()->json('data.id');
    $this->actingAs($this->mate, 'sanctum');
    $this->patchJson("/api/commons/reviews/{$review}/resolve", ['status' => 'approved'])->assertOk();
    expect(Notification::orderBy('id')->get(['user_id', 'type'])->map->only(['user_id', 'type'])->all())->toEqual([
        ['user_id' => $this->mate->id, 'type' => 'review_assigned'],
        ['user_id' => $this->owner->id, 'type' => 'review_resolved'],
    ]);
});

// ── Accounts ───────────────────────────────────────────────────────────

it('switches an account off and on, ending its sessions', function () {
    app(SuperuserSeeder::class)->run();
    $root = User::where('email', 'admin@acumenus.net')->firstOrFail();
    $second = User::factory()->create();
    $second->assignRole('super-admin');
    $manager = User::factory()->create();
    $manager->assignRole('admin');
    $this->mate->createToken('open session');
    $url = fn (User $user) => "/api/admin/users/{$user->id}/active";

    $this->putJson($url($this->mate), ['is_active' => false])->assertForbidden();

    $this->actingAs($manager, 'sanctum');
    $this->putJson($url($this->mate), [])->assertUnprocessable();
    $this->putJson($url($this->mate), ['is_active' => false])->assertOk()->assertJsonPath('is_active', false);
    expect($this->mate->tokens()->count())->toBe(0)
        ->and(UserAuditLog::where('action', 'account_deactivated')->value('user_id'))->toBe($manager->id);
    $this->putJson($url($this->mate), ['is_active' => true])->assertOk()->assertJsonPath('is_active', true);
    $this->putJson($url($manager), ['is_active' => false])->assertUnprocessable();
    $this->putJson($url($second), ['is_active' => false])->assertForbidden();

    $this->actingAs($second, 'sanctum');
    $this->putJson($url($root), ['is_active' => false])->assertUnprocessable();
    expect($root->fresh()->is_active)->toBeTrue();
});

// ── Genomic uploads ────────────────────────────────────────────────────

it('lists staged variants with the reason each one needs review', function () {
    $upload = GenomicUpload::create([
        'original_filename' => 'a.vcf', 'stored_path' => 'a.vcf', 'file_format' => 'vcf', 'genome_build' => 'GRCh38',
        'status' => 'review', 'file_size' => 1, 'uploaded_by' => $this->owner->id,
    ]);
    foreach (['matched', 'unmatched'] as $i => $status) {
        GenomicUploadVariant::create([
            'genomic_upload_id' => $upload->id, 'mapping_status' => $status, 'mapping_message' => "is {$status}", 'chromosome' => '7',
            'position' => 100 + $i, 'reference_allele' => 'A', 'alternate_allele' => 'T', 'variant_key' => "k{$i}",
        ]);
    }
    $url = "/api/genomics/uploads/{$upload->id}/staged-variants";
    $this->getJson($url)->assertOk()->assertJsonCount(2, 'data')->assertJsonMissingPath('data.0.raw_payload');
    $this->getJson("{$url}?mapping_status=unmatched")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.mapping_message', 'is unmatched');
    $this->getJson('/api/genomics/uploads/999999/staged-variants')->assertNotFound();
});
