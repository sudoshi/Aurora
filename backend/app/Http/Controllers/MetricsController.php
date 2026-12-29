<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Admin\SystemHealthController;
use App\Models\ClinicalCase;
use App\Models\User;
use App\Services\RequestMetrics;
use App\Services\SystemHealth\QueueHealth;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Redis;

/**
 * Prometheus-scrapeable metrics endpoint (W3-T05).
 *
 * Emits the Prometheus text exposition format (version 0.0.4) computed
 * point-in-time on each scrape. Every probe is individually guarded so a downed
 * dependency yields a 0/-1 gauge rather than failing the scrape — the handler
 * must never 500.
 */
class MetricsController extends Controller
{
    public function index(Request $request, RequestMetrics $metrics, SystemHealthController $health): Response
    {
        $token = config('services.metrics.token');
        if (empty($token) && ! in_array(config('app.env'), ['local', 'testing'], true)) {
            return response('', 404);
        }
        if (! empty($token) && ! hash_equals((string) $token, (string) $request->bearerToken())) {
            return response("# forbidden\n", 403)
                ->header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
        }

        $lines = [];

        $this->gauge($lines, 'aurora_up', 'Whether the Aurora API responded to the scrape.', 1);

        $version = (string) config('app.version', '2.0.0');
        $lines[] = '# HELP aurora_build_info Build information exposed as a constant gauge with a version label.';
        $lines[] = '# TYPE aurora_build_info gauge';
        $lines[] = 'aurora_build_info{version="'.$this->escapeLabel($version).'"} 1';

        $this->gauge(
            $lines,
            'aurora_queue_pending_jobs',
            'Jobs in the configured default, genomics and imaging queues. -1 if unavailable.',
            $this->safeCount(fn () => QueueHealth::pending()),
        );

        $this->gauge(
            $lines,
            'aurora_failed_jobs',
            'Number of failed jobs recorded in the failed_jobs table. -1 if unavailable.',
            $this->safeCount(fn () => DB::table((string) config('queue.failed.table', 'failed_jobs'))->count()),
        );

        $dependencies = [
            'database' => fn () => DB::connection()->getPdo() !== null,
            'redis' => fn () => (bool) Redis::ping(),
            'cache' => function () {
                cache()->put('metrics:probe', '1', 5);

                return cache()->get('metrics:probe') === '1';
            },
        ];

        $lines[] = '# HELP aurora_dependency_up Whether a hard dependency is reachable (1) or down (0).';
        $lines[] = '# TYPE aurora_dependency_up gauge';
        foreach ($dependencies as $name => $probe) {
            $up = $this->probe($probe) ? 1 : 0;
            $lines[] = 'aurora_dependency_up{dependency="'.$this->escapeLabel($name).'"} '.$up;
        }

        $lines[] = '# TYPE aurora_sync_fresh gauge';
        foreach ($health->syncStatus() as $key => $state) {
            $value = match ($state) {
                'healthy' => 1,
                'unknown' => -1,
                default => 0,
            };
            $lines[] = 'aurora_sync_fresh{source="'.$key.'"} '.$value;
        }
        if (config('broadcasting.default') === 'reverb') {
            $this->gauge($lines, 'aurora_reverb_up', 'Whether the Reverb server is reachable.', $this->probe(fn () => $health->realtimeReachable()) ? 1 : 0);
        }
        if (config('beta.synthetic')) {
            $lines[] = '# HELP aurora_heartbeat_up Whether the beta worker or scheduler has reported within 150 seconds.';
            $lines[] = '# TYPE aurora_heartbeat_up gauge';
            foreach (['scheduler', 'worker'] as $role) {
                $lines[] = 'aurora_heartbeat_up{role="'.$role.'"} '.(int) $this->probe(fn () => QueueHealth::hasHeartbeat($role));
            }
        }
        array_push($lines, ...$metrics->export());

        $users = $this->safeCount(fn () => User::query()->count());
        if ($users >= 0) {
            $this->gauge($lines, 'aurora_users_total', 'Total number of registered users.', $users);
        }

        $activeCases = $this->safeCount(fn () => ClinicalCase::query()->where('status', 'active')->count());
        if ($activeCases >= 0) {
            $this->gauge($lines, 'aurora_active_cases', 'Number of clinical cases with status=active.', $activeCases);
        }

        return response(implode("\n", $lines)."\n", 200)
            ->header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    }

    /**
     * Append a single-value gauge (HELP + TYPE + value) to the output.
     *
     * @param  list<string>  $lines
     */
    private function gauge(array &$lines, string $name, string $help, int $value): void
    {
        $lines[] = '# HELP '.$name.' '.$help;
        $lines[] = '# TYPE '.$name.' gauge';
        $lines[] = $name.' '.$value;
    }

    /**
     * Run a count probe, returning -1 on any failure so the scrape never breaks.
     *
     * @param  callable(): int  $probe
     */
    private function safeCount(callable $probe): int
    {
        try {
            return (int) $probe();
        } catch (\Throwable) {
            return -1;
        }
    }

    /**
     * Run a boolean liveness probe, returning false on any failure.
     *
     * @param  callable(): bool  $probe
     */
    private function probe(callable $probe): bool
    {
        try {
            return (bool) $probe();
        } catch (\Throwable) {
            return false;
        }
    }

    /**
     * Escape a Prometheus label value: backslash, double-quote, and newline.
     */
    private function escapeLabel(string $value): string
    {
        return str_replace(
            ['\\', '"', "\n"],
            ['\\\\', '\\"', '\\n'],
            $value,
        );
    }
}
