<?php

declare(strict_types=1);

use App\Models\User;

it('keeps a change note even when only the title changes', function () {
    $this->actingAs(User::factory()->create(), 'sanctum');
    $slug = $this->postJson('/api/commons/wiki', ['title' => 'Board preparation', 'body' => 'Bring the images.'])
        ->assertCreated()->json('data.slug');

    $this->patchJson("/api/commons/wiki/{$slug}", ['title' => 'Preparing for the board', 'edit_summary' => 'Clearer title'])->assertOk();
    $this->patchJson("/api/commons/wiki/{$slug}", ['tags' => ['board']])->assertOk();

    $revisions = $this->getJson("/api/commons/wiki/{$slug}/revisions")->assertOk()->json('data');
    expect($revisions)->toHaveCount(2)
        ->and(collect($revisions)->firstWhere('edit_summary', 'Clearer title')['body'])->toBe('Bring the images.');
});
