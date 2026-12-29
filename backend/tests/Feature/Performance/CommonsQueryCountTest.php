<?php

use App\Models\Commons\Attachment;
use App\Models\Commons\Channel;
use App\Models\Commons\ChannelMember;
use App\Models\Commons\Message;
use App\Models\Commons\ObjectReference;
use App\Models\Commons\Reaction;
use App\Models\User;

require_once __DIR__.'/queryCounts.php';

beforeEach(function () {
    $this->user = User::factory()->create();
    $this->actingAs($this->user, 'sanctum');
    $this->channel = Channel::factory()->private()->create(['created_by' => $this->user->id]);
    ChannelMember::factory()->create(['channel_id' => $this->channel->id, 'user_id' => $this->user->id]);
});

/** Each message gets its own author, reaction, attachment, reference and reply. */
function addMessages(Channel $channel, int $count, ?Message $parent = null): void
{
    foreach (range(1, $count) as $ignored) {
        $message = Message::factory()->create(['channel_id' => $channel->id, 'parent_id' => $parent?->id, 'body' => 'Synthetic nephrology message']);
        Reaction::create(['message_id' => $message->id, 'user_id' => User::factory()->create()->id, 'emoji' => 'thumbsup']);
        Attachment::create(['message_id' => $message->id, 'user_id' => $message->user_id, 'original_name' => 'a.pdf', 'stored_path' => 'a.pdf', 'mime_type' => 'application/pdf', 'size_bytes' => 1]);
        ObjectReference::create(['message_id' => $message->id, 'referenceable_type' => 'case', 'referenceable_id' => 1, 'display_name' => 'Synthetic']);
        Message::factory()->create(['channel_id' => $channel->id, 'parent_id' => $message->id, 'depth' => 1]);
    }
}

it('lists channel messages with a constant number of queries', function () {
    addMessages($this->channel, 2);
    $url = "/api/commons/channels/{$this->channel->slug}/messages";

    expectConstantQueries(fn () => $this->getJson($url)->assertOk(), fn () => addMessages($this->channel, 8));

    $this->getJson($url)->assertJsonCount(10, 'data')->assertJsonPath('data.0.reply_count', 1);
});

it('lists thread replies with a constant number of queries', function () {
    $parent = Message::factory()->create(['channel_id' => $this->channel->id]);
    addMessages($this->channel, 2, $parent);

    expectConstantQueries(
        fn () => $this->getJson("/api/commons/channels/{$this->channel->slug}/messages/{$parent->id}/replies")->assertOk(),
        fn () => addMessages($this->channel, 8, $parent),
    );
});

it('searches messages with a constant number of queries', function () {
    addMessages($this->channel, 2);

    expectConstantQueries(
        fn () => $this->getJson('/api/commons/messages/search?q=nephrology')->assertOk(),
        fn () => addMessages($this->channel, 8),
    );
    $this->getJson('/api/commons/messages/search?q=nephrology')->assertJsonCount(10, 'data');
});

it('lists channels and direct messages with a constant number of queries', function (string $path, string $type) {
    $add = function (int $count) use ($type): void {
        foreach (range(1, $count) as $ignored) {
            $channel = Channel::factory()->create(['type' => $type, 'created_by' => $this->user->id]);
            foreach ([$this->user, User::factory()->create()] as $member) {
                ChannelMember::factory()->create(['channel_id' => $channel->id, 'user_id' => $member->id]);
            }
        }
    };
    $add(2);

    expectConstantQueries(fn () => $this->getJson("/api/commons/{$path}")->assertOk(), fn () => $add(8));
})->with([['channels', 'topic'], ['dm', 'dm']]);
