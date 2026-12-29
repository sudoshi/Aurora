<?php

use App\Models\AbbyConversation;
use App\Models\AbbyMessage;
use App\Models\User;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    config(['services.ai.base_url' => 'http://ai.test', 'services.ai.context_days' => 30]);
    Http::preventStrayRequests();
    $this->user = User::factory()->create();
    $this->actingAs($this->user, 'sanctum');
});

it('resumes only persisted recent context with real user identity and provenance', function () {
    $thread = AbbyConversation::create(['user_id' => $this->user->id, 'title' => 'Synthetic', 'page_context' => 'cases']);
    $thread->messages()->create(['role' => 'user', 'content' => 'Previous question']);
    $thread->messages()->create(['role' => 'assistant', 'content' => 'Previous reply']);
    Http::fake(['http://ai.test/api/ai/abby/chat' => Http::response([
        'reply' => 'New reply', 'suggestions' => ['First', 'Second'], 'ai_status' => 'ok',
        'routing' => ['model' => 'test-model'],
    ])]);
    $this->postJson('/api/abby/chat', [
        'message' => 'Continue',
        'conversation_id' => $thread->id,
        'user_profile' => ['name' => 'Another user'],
        'history' => [['role' => 'assistant', 'content' => 'Unsaved reply']],
    ])->assertOk()->assertJsonPath('reply', 'New reply')
        ->assertJsonPath('conversation_id', $thread->id)
        ->assertJsonPath('ai_status', 'ok')->assertJsonPath('evidence_grade', 'llm_advisory');
    Http::assertSent(fn (Request $request) => $request['history'] === [
        ['role' => 'user', 'content' => 'Previous question'],
        ['role' => 'assistant', 'content' => 'Previous reply'],
    ] && $request['user_profile']['name'] === $this->user->name && $request['page_context'] === 'cases');
    $this->getJson('/api/abby/conversations/'.$thread->id)->assertOk()
        ->assertJsonCount(4, 'data.messages')
        ->assertJsonPath('data.messages.3.metadata.model', 'test-model')
        ->assertJsonPath('data.messages.3.metadata.evidence_grade', 'llm_advisory');
    $this->getJson('/api/abby/conversations?per_page=999')->assertJsonPath('data.per_page', 100);
});

it('retains a transcript but limits the model context by age, count and availability', function () {
    $thread = AbbyConversation::create(['user_id' => $this->user->id, 'title' => 'Limited', 'page_context' => 'cases']);
    foreach (range(0, 11) as $index) {
        $thread->messages()->create(['role' => 'user', 'content' => "Question {$index}"]);
    }
    $thread->messages()->create(['role' => 'assistant', 'content' => 'Expired'])
        ->forceFill(['created_at' => now()->subDays(31)])->save();
    $thread->messages()->create(['role' => 'assistant', 'content' => 'Offline', 'metadata' => ['ai_status' => 'degraded']]);
    Http::fake(['http://ai.test/*' => Http::response(['reply' => 'New reply'])]);
    $this->postJson('/api/abby/chat', ['message' => 'Continue', 'conversation_id' => $thread->id])->assertOk();
    Http::assertSent(fn (Request $request) => array_column($request['history'], 'content') === array_map(fn ($i) => "Question {$i}", range(2, 11)));
    expect($thread->messages()->count())->toBe(16);
});

it('labels unavailable results without provider details or fabricated suggestions', function (string $mode) {
    Http::fake(['http://ai.test/*' => match ($mode) {
        'connection' => Http::failedConnection(),
        'error' => Http::response(['detail' => 'provider error'], 503),
        'invalid' => Http::response(['reply' => ' ']),
        'degraded' => Http::response(['ai_status' => 'degraded', 'reply' => 'provider error']),
    }]);
    $response = $this->postJson('/api/abby/chat', ['message' => str_repeat('é', 55)])
        ->assertOk()->assertJsonPath('ai_status', 'degraded')
        ->assertJsonPath('evidence_grade', null)->assertJsonPath('suggestions', [])
        ->assertDontSee('provider error');
    $id = $response->json('conversation_id');
    expect(AbbyConversation::findOrFail($id)->title)->toBe(str_repeat('é', 50));
    expect(AbbyMessage::where('conversation_id', $id)->get()->pluck('metadata.ai_status')->all())->toBe(['degraded', 'degraded']);
    $this->deleteJson("/api/abby/conversations/{$id}")->assertOk();
    expect(AbbyMessage::where('conversation_id', $id)->count())->toBe(0);
})->with(['connection', 'error', 'invalid', 'degraded']);

it('keeps conversations scoped to their owner and rejects oversized turns', function () {
    $thread = AbbyConversation::create(['user_id' => User::factory()->create()->id, 'title' => 'Other']);
    $this->getJson('/api/abby/conversations/'.$thread->id)->assertNotFound();
    $this->deleteJson('/api/abby/conversations/'.$thread->id)->assertNotFound();
    $this->postJson('/api/abby/chat', ['message' => 'Continue', 'conversation_id' => $thread->id])->assertNotFound();
    $this->postJson('/api/abby/chat', ['message' => str_repeat('x', 4001)])->assertUnprocessable();
    $this->postJson('/api/abby/chat', ['message' => 'ok', 'page_context' => str_repeat('x', 65)])->assertUnprocessable();
    Http::assertNothingSent();
});

it('supports explicit per-user research preferences and resetting them', function () {
    $this->getJson('/api/abby/profile')->assertJsonPath('data.research_interests', []);
    $this->putJson('/api/abby/profile', [
        'research_interests' => ['Research'],
        'expertise_domains' => ['examples' => 0.3],
        'interaction_preferences' => ['verbosity' => 'terse'],
    ])->assertOk()->assertJsonPath('data.interaction_preferences.verbosity', 'terse');
    $this->putJson('/api/abby/profile', ['expertise_domains' => ['examples' => 50]])->assertUnprocessable();
    $this->getJson('/api/abby/profile')->assertJsonPath('data.research_interests.0', 'Research');
    $this->postJson('/api/abby/profile/reset')->assertOk();
    $this->getJson('/api/abby/profile')->assertJsonPath('data.research_interests', []);
});

it('records feedback on the user’s own successful model reply only', function () {
    Http::fake(['http://ai.test/*' => Http::response(['reply' => 'Example', 'ai_status' => 'ok'])]);
    $id = $this->postJson('/api/abby/chat', ['message' => 'Question'])->assertOk()->json('message_id');
    $feedback = ['message_id' => (string) $id, 'rating' => 'not_helpful', 'categories' => ['too_verbose']];
    $this->postJson('/api/commons/abby/feedback', $feedback)->assertOk();
    $reply = AbbyMessage::findOrFail($id);
    expect($reply->metadata['feedback']['categories'])->toBe(['too_verbose']);
    expect($reply->metadata['ai_status'])->toBe('ok');
    $this->actingAs(User::factory()->create(), 'sanctum')->postJson('/api/commons/abby/feedback', $feedback)->assertNotFound();
    $reply->update(['metadata' => ['ai_status' => 'degraded']]);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/commons/abby/feedback', $feedback)->assertUnprocessable();
});
