<?php

use App\Models\Commons\Activity;
use App\Models\Commons\Announcement;
use App\Models\Commons\Attachment;
use App\Models\Commons\Channel;
use App\Models\Commons\ChannelMember;
use App\Models\Commons\Message;
use App\Models\Commons\ObjectReference;
use App\Models\Commons\ReviewRequest;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    Storage::fake('local');
    Storage::fake('public');

    $this->member = User::factory()->create();
    $this->outsider = User::factory()->create();
    $this->channel = Channel::factory()->private()->create(['created_by' => $this->member->id]);
    ChannelMember::factory()->create(['channel_id' => $this->channel->id, 'user_id' => $this->member->id]);
    $this->message = Message::factory()->create([
        'channel_id' => $this->channel->id,
        'user_id' => $this->member->id,
        'body' => 'Confidential nephrology discussion',
    ]);
});

function attachmentFor(Message $message, string $path): Attachment
{
    return Attachment::create([
        'message_id' => $message->id,
        'user_id' => $message->user_id,
        'original_name' => 'report.pdf',
        'stored_path' => $path,
        'mime_type' => 'application/pdf',
        'size_bytes' => 7,
    ]);
}

it('restricts attachment downloads to channel viewers', function () {
    Storage::disk('local')->put('commons/1/report.pdf', 'content');
    $attachment = attachmentFor($this->message, 'commons/1/report.pdf');
    $url = "/api/commons/attachments/{$attachment->id}/download";

    $this->actingAs($this->outsider, 'sanctum')->getJson($url)->assertForbidden();
    $this->actingAs($this->member, 'sanctum')->get($url)->assertOk()->assertDownload('report.pdf');
});

it('still serves attachments stored on the public disk before the move', function () {
    Storage::disk('public')->put('commons/1/legacy.pdf', 'content');
    $attachment = attachmentFor($this->message, 'commons/1/legacy.pdf');

    $this->actingAs($this->member, 'sanctum')
        ->get("/api/commons/attachments/{$attachment->id}/download")
        ->assertOk()
        ->assertDownload('report.pdf');
});

it('stores new attachments on the private disk', function () {
    $response = $this->actingAs($this->member, 'sanctum')
        ->post("/api/commons/channels/{$this->channel->slug}/attachments", [
            'file' => UploadedFile::fake()->create('scan.pdf', 10, 'application/pdf'),
            'message_id' => $this->message->id,
        ], ['Accept' => 'application/json'])
        ->assertCreated();

    $path = $response->json('data.stored_path');
    Storage::disk('local')->assertExists($path);
    Storage::disk('public')->assertMissing($path);
});

it('hides private-channel messages from object discussions', function () {
    ObjectReference::create([
        'message_id' => $this->message->id,
        'referenceable_type' => 'patient',
        'referenceable_id' => 42,
        'display_name' => 'Patient 42',
    ]);
    $url = '/api/commons/objects/patient/42/discussions';

    $this->actingAs($this->outsider, 'sanctum')->getJson($url)->assertOk()->assertJsonCount(0, 'data');
    $this->actingAs($this->member, 'sanctum')->getJson($url)->assertOk()->assertJsonCount(1, 'data');
});

it('hides private-channel events from the global activity feed', function () {
    $public = Channel::factory()->create();
    foreach ([[$this->channel->id, 'Private event'], [$public->id, 'Public event'], [null, 'Global event']] as [$channelId, $title]) {
        Activity::create([
            'channel_id' => $channelId,
            'user_id' => $this->member->id,
            'event_type' => 'test',
            'title' => $title,
        ]);
    }

    $titles = fn (User $user) => collect($this->actingAs($user, 'sanctum')
        ->getJson('/api/commons/activities')->assertOk()->json('data'))->pluck('title')->sort()->values()->all();

    expect($titles($this->outsider))->toBe(['Global event', 'Public event']);
    expect($titles($this->member))->toBe(['Global event', 'Private event', 'Public event']);
});

it('restricts resolving a review to channel viewers', function () {
    $review = ReviewRequest::create([
        'message_id' => $this->message->id,
        'channel_id' => $this->channel->id,
        'requested_by' => $this->member->id,
        'status' => 'pending',
    ]);
    $url = "/api/commons/reviews/{$review->id}/resolve";

    $this->actingAs($this->outsider, 'sanctum')->patchJson($url, ['status' => 'approved'])->assertForbidden();
    expect($review->fresh()->status)->toBe('pending');
    $this->actingAs($this->member, 'sanctum')->patchJson($url, ['status' => 'approved'])->assertOk();
});

it('restricts private-channel announcements to channel viewers', function () {
    $announcement = Announcement::create([
        'channel_id' => $this->channel->id,
        'user_id' => $this->member->id,
        'title' => 'Private notice',
        'body' => 'Body',
        'category' => 'general',
    ]);
    $url = "/api/commons/announcements?channel={$this->channel->slug}";

    $this->actingAs($this->outsider, 'sanctum')->getJson($url)->assertForbidden();
    $this->actingAs($this->outsider, 'sanctum')
        ->postJson("/api/commons/announcements/{$announcement->id}/bookmark")
        ->assertForbidden();
    $this->actingAs($this->member, 'sanctum')->getJson($url)->assertOk()->assertJsonCount(1, 'data');
});
