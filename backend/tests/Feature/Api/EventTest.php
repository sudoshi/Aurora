<?php

use App\Models\Event;
use App\Models\User;
use Spatie\Permission\Models\Role;

beforeEach(function () {
    $this->user = User::factory()->create([
        'is_active' => true,
        'must_change_password' => false,
    ]);
});

describe('GET /api/events', function () {
    it('requires authentication', function () {
        $response = $this->getJson('/api/events');

        $response->assertStatus(401);
    });

    it('returns paginated event list', function () {
        Event::factory()->count(3)->create();

        $response = $this->actingAs($this->user, 'sanctum')
            ->getJson('/api/events');

        $response->assertStatus(200)
            ->assertJsonStructure([
                'success',
                'message',
                'data',
                'meta' => ['total', 'page', 'per_page', 'last_page'],
            ]);
    });

    it('filters events by search term', function () {
        Event::factory()->create(['title' => 'Tumor Board Meeting']);
        Event::factory()->create(['title' => 'Staff Huddle']);

        $response = $this->actingAs($this->user, 'sanctum')
            ->getJson('/api/events?search=Tumor');

        $response->assertStatus(200);
    });

    it('filters events by date range', function () {
        $response = $this->actingAs($this->user, 'sanctum')
            ->getJson('/api/events?start_date=2026-01-01&end_date=2026-12-31');

        $response->assertStatus(200);
    });
});

describe('POST /api/events', function () {
    it('creates an event with valid data', function () {
        $payload = [
            'title' => 'New Clinical Review',
            'time' => '2026-04-15 14:00:00',
            'duration' => 60,
            'location' => 'Conference Room A',
            'category' => 'clinical',
        ];

        $response = $this->actingAs($this->user, 'sanctum')
            ->postJson('/api/events', $payload);

        $response->assertStatus(201)
            ->assertJsonPath('success', true);

        $this->assertDatabaseHas('dev.events', [
            'title' => 'New Clinical Review',
        ]);
    });

    it('returns 422 for missing required fields', function () {
        $response = $this->actingAs($this->user, 'sanctum')
            ->postJson('/api/events', []);

        $response->assertStatus(422);
    });

    it('returns 422 for invalid time format', function () {
        $response = $this->actingAs($this->user, 'sanctum')
            ->postJson('/api/events', [
                'title' => 'Test Event',
                'time' => 'not-a-date',
                'duration' => 60,
                'location' => 'Room B',
                'category' => 'clinical',
            ]);

        $response->assertStatus(422);
    });

    it('requires authentication', function () {
        $response = $this->postJson('/api/events', [
            'title' => 'Unauthorized Event',
        ]);

        $response->assertStatus(401);
    });
});

describe('PUT /api/events/{id}', function () {
    it('updates an existing event', function () {
        $event = Event::factory()->create([
            'title' => 'Original Title',
            'created_by' => $this->user->id,
        ]);

        $response = $this->actingAs($this->user, 'sanctum')
            ->putJson("/api/events/{$event->id}", [
                'title' => 'Updated Title',
                'time' => '2026-04-15 14:00:00',
                'duration' => 90,
                'location' => 'Room C',
                'category' => 'administrative',
            ]);

        $response->assertStatus(200)
            ->assertJsonPath('success', true);
    });

    it('returns 404 for non-existent event', function () {
        $response = $this->actingAs($this->user, 'sanctum')
            ->putJson('/api/events/99999', [
                'title' => 'Ghost Event',
                'time' => '2026-04-15 14:00:00',
                'duration' => 60,
                'location' => 'Room D',
                'category' => 'clinical',
            ]);

        $response->assertStatus(404);
    });
});

describe('DELETE /api/events/{id}', function () {
    it('deletes an existing event', function () {
        $event = Event::factory()->create(['created_by' => $this->user->id]);

        $response = $this->actingAs($this->user, 'sanctum')
            ->deleteJson("/api/events/{$event->id}");

        $response->assertStatus(200)
            ->assertJsonPath('success', true);

        $this->assertDatabaseMissing('dev.events', [
            'id' => $event->id,
        ]);
    });

    it('returns 404 for non-existent event', function () {
        $response = $this->actingAs($this->user, 'sanctum')
            ->deleteJson('/api/events/99999');

        $response->assertStatus(404);
    });
});

describe('GET /api/events/upcoming', function () {
    it('returns upcoming events', function () {
        Event::factory()->create([
            'time' => now()->addDays(1),
        ]);

        $response = $this->actingAs($this->user, 'sanctum')
            ->getJson('/api/events/upcoming');

        $response->assertStatus(200)
            ->assertJsonPath('success', true);
    });

    it('respects limit parameter', function () {
        $response = $this->actingAs($this->user, 'sanctum')
            ->getJson('/api/events/upcoming?limit=3');

        $response->assertStatus(200);
    });
});

describe('calendar ownership', function () {
    it('records who added an entry and names people without their contact details', function () {
        $colleague = User::factory()->create(['is_active' => true]);
        $id = $this->actingAs($this->user, 'sanctum')->postJson('/api/events', [
            'title' => 'Grand rounds', 'time' => now()->addDay()->toIso8601ZuluString(), 'duration' => 60,
            'location' => 'Auditorium', 'category' => 'educational', 'team_members' => [['user_id' => $colleague->id]],
        ])->assertCreated()->assertJsonPath('data.created_by', $this->user->id)->json('data.id');

        $row = collect($this->getJson('/api/events')->json('data'))->firstWhere('id', $id);
        expect($row['creator'])->toBe(['id' => $this->user->id, 'name' => $this->user->name])
            ->and(array_keys($row['team_members'][0]))->toEqualCanonicalizing(['id', 'name', 'pivot']);
    });

    it('lets only the person who added an entry, or an administrator, change or delete it', function () {
        $event = Event::factory()->create(['created_by' => $this->user->id, 'title' => 'Mine']);
        $other = User::factory()->create(['is_active' => true, 'must_change_password' => false]);

        $this->actingAs($other, 'sanctum')->putJson("/api/events/{$event->id}", ['title' => 'Taken'])->assertForbidden();
        $this->deleteJson("/api/events/{$event->id}")->assertForbidden();
        $this->getJson("/api/events/{$event->id}")->assertOk()->assertJsonPath('data.title', 'Mine');

        Role::findOrCreate('admin', 'web');
        $other->assignRole('admin');
        $this->actingAs($other->fresh(), 'sanctum')->putJson("/api/events/{$event->id}", ['title' => 'Corrected'])->assertOk();
        $this->deleteJson("/api/events/{$event->id}")->assertOk();
    });

    it('lists the soonest first when asked, and refuses an impossible length', function () {
        $later = Event::factory()->create(['time' => now()->addDays(9)]);
        $soon = Event::factory()->create(['time' => now()->addDays(2)]);
        Event::factory()->create(['time' => now()->subDay()]);

        $ids = $this->actingAs($this->user, 'sanctum')
            ->getJson('/api/events?order=asc&start_date='.now()->toIso8601ZuluString())->json('data.*.id');
        expect($ids)->toBe([$soon->id, $later->id]);

        $this->putJson("/api/events/{$soon->id}", ['duration' => 0])->assertUnprocessable();
    });
});
