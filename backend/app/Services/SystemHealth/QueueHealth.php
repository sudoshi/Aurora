<?php

namespace App\Services\SystemHealth;

use Illuminate\Support\Facades\Queue;

final class QueueHealth
{
    public static function pending(): int
    {
        $driver = config('queue.default');
        $default = config("queue.connections.{$driver}.queue", 'default');
        $queues = array_unique([$default, 'genomics', 'imaging', config('services.clinvar.queue')]);
        $size = 0;
        foreach ($queues as $queue) {
            $size += Queue::connection()->size($queue);
        }

        return $size;
    }

    public static function hasHeartbeat(string $role): bool
    {
        // Redis may store numeric values as decimal strings. Test the time
        // window as well as the shape so a stale or future value cannot pass.
        $last = filter_var(cache()->get("beta:{$role}"), FILTER_VALIDATE_INT);
        $now = now()->getTimestamp();

        return $last !== false && $last <= $now && ($now - $last) < 150;
    }
}
