<?php

use App\Http\Middleware\RecordRequestMetrics;
use App\Services\RequestMetrics;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Redis;

uses(RefreshDatabase::class);

it('exposes Prometheus metrics without sanctum auth when no token configured', function () {
    config(['services.metrics.token' => null]);

    $response = $this->get('/api/metrics');

    $response->assertOk();
    expect($response->headers->get('Content-Type'))->toContain('text/plain');

    $body = $response->getContent();
    expect($body)->toContain('aurora_up 1');
    expect($body)->toContain('aurora_queue_pending_jobs');
    expect($body)->toContain('aurora_dependency_up{dependency="database"}');
});

it('emits HELP and TYPE lines for the core gauges', function () {
    config(['services.metrics.token' => null]);

    $body = $this->get('/api/metrics')->getContent();

    expect($body)->toContain('# TYPE aurora_up gauge');
    expect($body)->toContain('# TYPE aurora_build_info gauge');
    expect($body)->toContain('aurora_build_info{version=');
});

it('rejects scrapes without the bearer token when a token is configured', function () {
    config(['services.metrics.token' => 'secret']);

    $this->get('/api/metrics')->assertStatus(403);
});

it('allows scrapes with the correct bearer token when a token is configured', function () {
    config(['services.metrics.token' => 'secret']);

    $this->withHeaders(['Authorization' => 'Bearer secret'])
        ->get('/api/metrics')
        ->assertOk()
        ->assertSee('aurora_up 1');
});

it('disables unauthenticated deployment scrapes when no token is configured', function (string $env) {
    config(['app.env' => $env, 'services.metrics.token' => null]);
    $this->get('/api/metrics')->assertNotFound();
})->with(['production', 'beta', 'staging']);

it('reports sync freshness and the scheduler status using bounded labels', function () {
    config(['beta.synthetic' => true, 'services.metrics.token' => null]);
    cache()->put('beta:scheduler', (string) now()->timestamp);
    $this->get('/api/metrics')->assertOk()
        ->assertSee('aurora_sync_fresh{source="clingen_sync"}', false)
        ->assertSee('# TYPE aurora_heartbeat_up gauge', false)
        ->assertSee('aurora_heartbeat_up{role="scheduler"} 1', false)
        ->assertSee('aurora_heartbeat_up{role="worker"} 0', false);
});

it('keeps latency and failure counters across requests without paths or identifiers', function () {
    config(['services.metrics.enabled' => true]);
    $store = new class
    {
        public array $entries = [];

        public function pipeline($handler): void
        {
            $handler($this);
        }

        public function hincrby($name, $key, $value): void
        {
            $this->entries[$key] = ($this->entries[$key] ?? 0) + $value;
        }

        public function hgetall($name): array
        {
            return $this->entries;
        }
    };
    Redis::shouldReceive('connection')->andReturn($store);
    $metrics = app(RequestMetrics::class);
    $metrics->record(200, 10000);
    $metrics->record(504, 250001);
    $metrics->failedJob();

    $request = Request::create('/api/patients/555', 'GET');
    app(RecordRequestMetrics::class)->handle($request, fn () => response('', 404));
    $text = implode("\n", $metrics->export());
    expect($text)->toContain('aurora_http_duration_seconds_count 3')
        ->toContain('aurora_http_duration_seconds_bucket{le="0.25"} 2')
        ->toContain('aurora_http_duration_seconds_bucket{le="+Inf"} 3')
        ->toContain('aurora_jobs_failed_total 1')
        ->toContain('aurora_http_requests_total{status="4xx"} 1')
        ->toContain('aurora_http_requests_total{status="5xx"} 1')
        ->not->toContain('patients')->not->toContain('/api/');
});

it('does not fail the request if metrics storage is unavailable', function () {
    config(['services.metrics.enabled' => true]);
    Redis::shouldReceive('connection')->andThrow(new RuntimeException('test outage'));
    $request = Request::create('/api/example');
    $response = app(RecordRequestMetrics::class)->handle($request, fn () => response('ok'));
    expect($response->getStatusCode())->toBe(200)
        ->and(app(RequestMetrics::class)->export())->toBe(['# TYPE aurora_metrics_store_up gauge', 'aurora_metrics_store_up 0']);
});
