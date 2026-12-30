<?php

use App\Models\Commons\Channel;
use App\Models\Commons\ChannelMember;
use App\Models\Commons\Message;
use App\Models\User;

beforeEach(function () {
    $this->author = User::factory()->create();
    $this->reader = User::factory()->create();
    $this->channel = Channel::factory()->private()->create(['created_by' => $this->author->id]);
    foreach ([$this->author, $this->reader] as $user) {
        ChannelMember::factory()->create(['channel_id' => $this->channel->id, 'user_id' => $user->id, 'last_read_at' => null]);
    }
    $this->message = Message::factory()->create(['channel_id' => $this->channel->id, 'user_id' => $this->author->id]);
    $this->base = "/api/commons/channels/{$this->channel->slug}";
});

it('records pins and reviews in the channel feed', function () {
    $this->actingAs($this->author, 'sanctum');
    $this->postJson("{$this->base}/pins", ['message_id' => $this->message->id])->assertCreated();
    $this->postJson("{$this->base}/pins", ['message_id' => $this->message->id])->assertCreated();
    $review = $this->postJson("{$this->base}/reviews", ['message_id' => $this->message->id])->assertCreated()->json('data.id');
    $this->actingAs($this->reader, 'sanctum')->patchJson("/api/commons/reviews/{$review}/resolve", ['status' => 'approved'])->assertOk();

    $feed = collect($this->getJson("{$this->base}/activities")->assertOk()->json('data'));
    expect($feed->pluck('event_type')->sort()->values()->all())->toBe(['message_pinned', 'review_requested', 'review_resolved'])
        ->and($feed->firstWhere('event_type', 'review_resolved')['user']['id'])->toBe($this->reader->id);
});

it('keeps a private channel out of the feed of people who cannot open it', function () {
    $this->actingAs($this->author, 'sanctum');
    $this->postJson("{$this->base}/pins", ['message_id' => $this->message->id])->assertCreated();
    $this->postJson('/api/commons/wiki', ['title' => 'Board preparation', 'body' => 'Bring the images.'])->assertCreated();

    $feed = collect($this->actingAs(User::factory()->create(), 'sanctum')->getJson('/api/commons/activities')->assertOk()->json('data'));
    expect($feed->pluck('event_type')->all())->toBe(['article_created'])
        ->and($feed[0]['title'])->toBe('Wrote the article "Board preparation"');
});

it('does not count your own messages as unread', function () {
    $this->actingAs($this->author, 'sanctum')->getJson('/api/commons/channels/unread')->assertOk()->assertJsonPath('data', []);
    $this->actingAs($this->reader, 'sanctum')->getJson('/api/commons/channels/unread')->assertOk()->assertJsonPath('data.0.unread', 1);
});
