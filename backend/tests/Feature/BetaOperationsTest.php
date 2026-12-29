<?php

use App\Services\SystemHealth\QueueHealth;
use Illuminate\Support\Facades\Queue;

it('accepts recent Redis strings and integer heartbeats only', function () {
    $this->freezeTime();
    $now = now()->getTimestamp();
    foreach ([$now, (string) ($now - 149)] as $recent) {
        cache()->put('beta:worker', $recent);
        expect(QueueHealth::hasHeartbeat('worker'))->toBeTrue();
    }
    foreach (['', null, 'offline', $now - 150, $now + 3600] as $invalid) {
        cache()->put('beta:worker', $invalid);
        expect(QueueHealth::hasHeartbeat('worker'))->toBeFalse();
    }
});

it('includes the named queues in pending work without double counting', function () {
    config(['queue.default' => 'redis', 'queue.connections.redis.queue' => 'genomics']);
    $driver = Mockery::mock(Illuminate\Contracts\Queue\Queue::class);
    $driver->shouldReceive('size')->with('genomics')->once()->andReturn(3);
    $driver->shouldReceive('size')->with('imaging')->once()->andReturn(9);
    Queue::shouldReceive('connection')->twice()->andReturn($driver);

    expect(QueueHealth::pending())->toBe(12);
});
