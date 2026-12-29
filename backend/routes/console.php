<?php

use App\Services\SystemHealth\QueueHealth;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

if (config('beta.synthetic')) {
    // Check actual dispatch and execution across processes. A running PHP
    // process alone does not mean a scheduled task can reach its worker.
    Artisan::command('beta:heartbeat', function () {
        cache()->put('beta:worker', now()->getTimestamp(), 180);
    });

    Schedule::call(function () {
        cache()->put('beta:scheduler', now()->getTimestamp(), 180);
        Artisan::queue('beta:heartbeat');
    })->name('beta-heartbeats')->everyMinute();

    foreach (['scheduler', 'worker'] as $role) {
        Artisan::command("beta:check-{$role}", function () use ($role) {
            return QueueHealth::hasHeartbeat($role) ? 0 : 1;
        });
    }
} else {
    Schedule::command('genomics:refresh-evidence')->weekly()->sundays()->at('02:00')->withoutOverlapping();
    Schedule::command('genomics:reanalyze-variants')->monthlyOn(8, '03:00')->withoutOverlapping();
    Schedule::command('genomics:reanalyze-gene-validity')->monthlyOn(9, '03:00')->withoutOverlapping();
}
