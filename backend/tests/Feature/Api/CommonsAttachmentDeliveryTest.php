<?php

use App\Events\Commons\MessageUpdated;
use App\Models\Commons\Channel;
use App\Models\Commons\Message;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    Storage::fake('local');
    Event::fake([MessageUpdated::class]);
    $this->author = User::factory()->create();
    $this->channel = Channel::factory()->create(['created_by' => $this->author->id]);
    $this->post = Message::factory()->create([
        'user_id' => $this->author->id, 'channel_id' => $this->channel->id, 'body' => 'Fixture message',
    ]);
    $this->upload = "/api/commons/channels/{$this->channel->slug}/attachments";
    $this->form = [
        'file' => UploadedFile::fake()->createWithContent('fixture.txt', 'Synthetic attachment'),
        'message_id' => $this->post->id,
    ];
});

it('pushes the saved file list to the existing message and updates it after removal', function () {
    $data = $this->actingAs($this->author, 'sanctum')
        ->post($this->upload, $this->form, ['Accept' => 'application/json'])
        ->assertCreated()->json('data');
    Event::assertDispatched(MessageUpdated::class, function (MessageUpdated $event) use ($data) {
        $content = $event->broadcastWith();
        $file = $content['message']['attachments'][0] ?? [];

        return $content['action'] === 'updated'
            && $content['message']['id'] === $this->post->id
            && $event->broadcastOn()[0]->name === 'private-commons.channel.'.$this->channel->id
            && $file['id'] === $data['id'] && $file['original_name'] === 'fixture.txt'
            && ! isset($file['stored_path']);
    });
    $this->get("/api/commons/attachments/{$data['id']}/download")
        ->assertDownload('fixture.txt')->assertStreamedContent('Synthetic attachment');
    $this->deleteJson("/api/commons/attachments/{$data['id']}")->assertOk();
    Event::assertDispatchedTimes(MessageUpdated::class, 2);
    Event::assertDispatched(MessageUpdated::class, fn ($e) => $e->broadcastWith()['message']['attachments'] === []);
});

it('keeps uploads on the sender’s own active message', function () {
    $this->actingAs(User::factory()->create(), 'sanctum')
        ->post($this->upload, $this->form, ['Accept' => 'application/json'])->assertForbidden();
    $this->post->update(['deleted_at' => now()]);
    $this->actingAs($this->author, 'sanctum')
        ->post($this->upload, $this->form, ['Accept' => 'application/json'])->assertNotFound();
    Event::assertNotDispatched(MessageUpdated::class);
    expect(Storage::disk('local')->allFiles())->toBeEmpty();
});
