<?php

it('sets hardening headers on API responses', function () {
    $response = $this->getJson('/api/health');

    $response->assertHeader('X-Content-Type-Options', 'nosniff');
    $response->assertHeader('X-Frame-Options', 'DENY');
    $response->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    $response->assertHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

    expect($response->headers->get('Content-Security-Policy'))
        ->toContain("default-src 'self'")
        // OHIF is embedded same-origin (/ohif/), so frame-src is locked to 'self';
        // frame-ancestors 'none' blocks Aurora itself from being framed (W4-T06).
        ->toContain("frame-src 'self'")
        ->toContain("frame-ancestors 'none'")
        ->toContain("object-src 'none'");
});

it('includes only the configured local Reverb socket in the development policy', function () {
    app()->detectEnvironment(fn () => 'local');
    config([
        'broadcasting.default' => 'reverb',
        'broadcasting.connections.reverb.options' => ['scheme' => 'http', 'host' => '127.0.0.1', 'port' => 8092],
    ]);
    $policy = fn () => $this->getJson('/api/health')->headers->get('Content-Security-Policy');
    expect($policy())->toContain('ws://127.0.0.1:8092')->toContain("frame-src 'self'");
    config(['broadcasting.connections.reverb.options.host' => 'external.example']);
    expect($policy())->not->toContain('external.example');
});
