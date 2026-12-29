<?php

use App\Http\Controllers\ImagingViewerController;
use App\Models\User;
use App\Models\UserAuditLog;

it('assigns one clinical audit feature to every protected clinical workflow route', function () {
    $clinical = ['ai', 'abby', 'dashboard', 'patients', 'flags', 'tasks', 'odysseys', 'phenotypes', 'imaging',
        'genomics', 'genomic-variants', 'classifications', 'classification-criteria', 'kb-alerts', 'radiogenomics',
        'fingerprint', 'cases', 'documents', 'decisions', 'sessions', 'follow-ups', 'commons'];
    $checked = [];
    foreach (app('router')->getRoutes() as $route) {
        $segments = explode('/', $route->uri());
        if ($segments[0] !== 'api' || ! in_array($segments[1] ?? '', $clinical, true)) {
            continue;
        }
        $checked[] = $segments[1];
        // Each image request has cookie-based identity. The controller
        // records access once per study (see ImagingViewerAccessTest).
        if ($route->uri() === 'api/imaging/viewer-authorization/{studyUid}') {
            expect(ltrim($route->getActionName(), '\\'))->toBe(ImagingViewerController::class.'@authorizeStudy');

            continue;
        }
        $audit = array_filter($route->gatherMiddleware(), fn ($name) => str_starts_with($name, 'audit.phi:'));
        $this->assertCount(1, $audit, $route->uri());
    }
    expect(array_diff($clinical, $checked))->toBeEmpty();
});

it('records a phi.access audit row when a clinician reads patient data', function () {
    $user = User::factory()->create();

    $this->actingAs($user, 'sanctum')
        ->getJson('/api/patients')
        ->assertOk();

    $log = UserAuditLog::query()
        ->where('user_id', $user->id)
        ->where('action', 'phi.access')
        ->where('feature', 'patients')
        ->latest('id')
        ->first();

    expect($log)->not->toBeNull();
    expect($log->metadata['method'] ?? null)->toBe('GET');
    expect($log->metadata['path'] ?? null)->toBe('api/patients');
});

it('does not record a phi.access audit row for non-PHI endpoints', function () {
    $this->getJson('/api/health')->assertOk();

    expect(UserAuditLog::where('action', 'phi.access')->count())->toBe(0);
});

it('does not record a phi.access audit row for unauthenticated requests', function () {
    $this->getJson('/api/patients')->assertUnauthorized();

    expect(UserAuditLog::where('action', 'phi.access')->count())->toBe(0);
});

it('records a phi.write audit row when a clinician creates a patient', function () {
    $user = User::factory()->create();

    $response = $this->actingAs($user, 'sanctum')->postJson('/api/patients', [
        'mrn' => 'MRN-'.uniqid(),
        'first_name' => 'Ada',
        'last_name' => 'Lovelace',
    ]);

    expect($response->status())->toBeLessThan(400);

    $log = UserAuditLog::query()
        ->where('user_id', $user->id)
        ->where('action', 'phi.write')
        ->where('feature', 'patients')
        ->latest('id')
        ->first();

    expect($log)->not->toBeNull();
    expect($log->metadata['method'] ?? null)->toBe('POST');
});

it('does not record an audit row for a 4xx response', function () {
    $user = User::factory()->create();

    $this->actingAs($user, 'sanctum')
        ->getJson('/api/patients/99999999/profile')
        ->assertNotFound();

    expect(UserAuditLog::where('action', 'phi.access')->count())->toBe(0);
});

it('does not break the response when the audit write throws', function () {
    $user = User::factory()->create();

    // Force the audit insert to fail for the duration of this test only.
    UserAuditLog::saving(function () {
        throw new RuntimeException('db down');
    });

    try {
        $response = $this->actingAs($user, 'sanctum')->getJson('/api/patients');

        expect($response->status())->toBeLessThan(500);
        $response->assertOk();
    } finally {
        // Don't let the saving hook leak into other tests.
        UserAuditLog::flushEventListeners();
    }
});
