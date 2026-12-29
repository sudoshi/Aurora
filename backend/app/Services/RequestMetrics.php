<?php

namespace App\Services;

use Illuminate\Support\Facades\Redis;
use Throwable;

/**
 * One Redis hash shared by all FPM processes. Fields are bounded constants.
 * No request IDs, URLs, payloads, user IDs or database values enter the labels.
 */
final class RequestMetrics
{
    private const KEY = 'metrics:requests:v1';

    private const BUCKETS_MS = [25, 50, 100, 250, 500, 1000, 2500, 5000, 15000, 60000];

    public function record(int $status, int $elapsedMicroseconds): void
    {
        if (! config('services.metrics.enabled')) {
            return;
        }
        $bucket = 'inf';
        foreach (self::BUCKETS_MS as $ms) {
            if ($elapsedMicroseconds <= $ms * 1000) {
                $bucket = (string) $ms;
                break;
            }
        }
        $code = max(1, min(5, intdiv($status, 100))).'xx';
        try {
            Redis::connection()->pipeline(function ($redis) use ($bucket, $code, $elapsedMicroseconds) {
                $redis->hincrby(self::KEY, "bucket:{$bucket}", 1);
                $redis->hincrby(self::KEY, $code, 1);
                $redis->hincrby(self::KEY, 'microseconds', $elapsedMicroseconds);
            });
        } catch (Throwable) {
            // Metrics must not make a request fail during a Redis outage.
        }
    }

    public function failedJob(): void
    {
        if (config('services.metrics.enabled')) {
            try {
                Redis::connection()->hincrby(self::KEY, 'failed_jobs', 1);
            } catch (Throwable) {
                // The failed_jobs database record remains available.
            }
        }
    }

    /** @return list<string> */
    public function export(): array
    {
        if (! config('services.metrics.enabled')) {
            return [];
        }
        try {
            $values = Redis::connection()->hgetall(self::KEY);
        } catch (Throwable) {
            return ['# TYPE aurora_metrics_store_up gauge', 'aurora_metrics_store_up 0'];
        }

        $lines = [
            '# TYPE aurora_metrics_store_up gauge',
            'aurora_metrics_store_up 1',
            '# TYPE aurora_jobs_failed_total counter',
            'aurora_jobs_failed_total '.(int) ($values['failed_jobs'] ?? 0),
            '# TYPE aurora_http_requests_total counter',
        ];
        foreach (['1xx', '2xx', '3xx', '4xx', '5xx'] as $code) {
            $lines[] = 'aurora_http_requests_total{status="'.$code.'"} '.(int) ($values[$code] ?? 0);
        }
        $lines[] = '# TYPE aurora_http_duration_seconds histogram';
        $count = 0;
        foreach (self::BUCKETS_MS as $ms) {
            $count += (int) ($values["bucket:{$ms}"] ?? 0);
            $lines[] = 'aurora_http_duration_seconds_bucket{le="'.($ms / 1000).'"} '.$count;
        }
        $count += (int) ($values['bucket:inf'] ?? 0);
        $lines[] = 'aurora_http_duration_seconds_bucket{le="+Inf"} '.$count;
        $lines[] = 'aurora_http_duration_seconds_count '.$count;
        $lines[] = 'aurora_http_duration_seconds_sum '.((int) ($values['microseconds'] ?? 0) / 1000000);

        return $lines;
    }
}
