<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\ImagingStudy;
use App\Models\User;
use App\Models\UserAuditLog;

const VIEWER_UID = '1.2.826.0.1.3680043.10.1';

beforeEach(function () {
    config(['imaging_viewer.enabled' => true]);
    $this->user = User::factory()->create(['is_active' => true]);
    $this->token = $this->user->createToken('auth-token');
    ImagingStudy::create([
        'patient_id' => ClinicalPatient::factory()->create()->id,
        'study_uid' => VIEWER_UID,
        'modality' => 'CT',
    ]);
});

function viewerCookie($test): string
{
    $response = $test->withToken($test->token->plainTextToken)
        ->postJson('/api/imaging/viewer-session')->assertNoContent();
    app('auth')->forgetGuards();

    return $response->getCookie('aurora_imaging', false)->getValue();
}

function authorizeStudy($test, ?string $cookie, string $uid = VIEWER_UID)
{
    $test->flushHeaders();

    return $test->call('GET', "/api/imaging/viewer-authorization/{$uid}", [], $cookie === null ? [] : ['aurora_imaging' => $cookie]);
}

it('is disconnected unless explicitly enabled', function () {
    $cookie = viewerCookie($this);
    config(['imaging_viewer.enabled' => false]);

    authorizeStudy($this, $cookie)->assertForbidden();
    $this->withToken($this->token->plainTextToken)->postJson('/api/imaging/viewer-session')->assertNotFound();
    expect((require config_path('imaging_viewer.php'))['enabled'])->toBeFalse();
});

it('requires a signed-in user to start a viewer session', function () {
    $this->postJson('/api/imaging/viewer-session')->assertUnauthorized();
});

it('issues a short-lived cookie that scripts and other paths cannot use', function () {
    $cookie = $this->withToken($this->token->plainTextToken)
        ->postJson('/api/imaging/viewer-session')->assertNoContent()->getCookie('aurora_imaging', false);

    expect($cookie->isHttpOnly())->toBeTrue();
    expect($cookie->getSameSite())->toBe('strict');
    expect($cookie->getPath())->toBe('/orthanc/');
    expect($cookie->getExpiresTime())->toBeLessThanOrEqual(now()->addMinutes(15)->timestamp);
    expect($cookie->getValue())->not->toContain($this->token->plainTextToken);
});

it('allows a study Aurora holds and refuses one it does not', function () {
    $cookie = viewerCookie($this);

    authorizeStudy($this, $cookie)->assertNoContent();
    // The PACS is shared, so unknown studies may belong to another application.
    authorizeStudy($this, $cookie, '1.2.826.0.1.3680043.10.999')->assertForbidden();
});

it('opens only the listed example scans on a synthetic site', function () {
    config(['beta.synthetic' => true]);
    $scans = json_decode(file_get_contents(resource_path('imaging/example-scans.json')), true);
    $cookie = viewerCookie($this);

    authorizeStudy($this, $cookie, $scans[0]['scan'])->assertNoContent();
    // Neither a study registered in Aurora nor the synthetic study's own UID is on the list.
    authorizeStudy($this, $cookie)->assertForbidden();
    authorizeStudy($this, $cookie, $scans[0]['illustrates'])->assertForbidden();
    authorizeStudy($this, $cookie, $scans[0]['scan'].'.1')->assertForbidden();
    authorizeStudy($this, $cookie, substr($scans[0]['scan'], 0, -1))->assertForbidden();
});

it('does not treat example scans as Aurora studies outside a synthetic site', function () {
    $scans = json_decode(file_get_contents(resource_path('imaging/example-scans.json')), true);

    authorizeStudy($this, viewerCookie($this), $scans[0]['scan'])->assertForbidden();
});

it('refuses missing, tampered and expired cookies', function () {
    $cookie = viewerCookie($this);

    authorizeStudy($this, null)->assertUnauthorized();
    authorizeStudy($this, substr($cookie, 0, -6).'AAAAAA')->assertUnauthorized();
    $this->travel(16)->minutes();
    authorizeStudy($this, $cookie)->assertUnauthorized();
});

it('ends viewer access on logout and on deactivation', function () {
    $cookie = viewerCookie($this);
    $this->user->forceFill(['is_active' => false])->save();
    authorizeStudy($this, $cookie)->assertUnauthorized();

    $this->user->forceFill(['is_active' => true])->save();
    authorizeStudy($this, $cookie)->assertNoContent();
    $this->user->tokens()->delete();
    authorizeStudy($this, $cookie)->assertUnauthorized();
});

it('audits a viewed study once per window, not once per image', function () {
    $cookie = viewerCookie($this);
    foreach (range(1, 5) as $_) {
        authorizeStudy($this, $cookie)->assertNoContent();
    }
    $views = fn () => UserAuditLog::where('user_id', $this->user->id)->where('feature', 'imaging-viewer');

    expect($views()->count())->toBe(1);
    expect($views()->first()->metadata['study_uid'])->toBe(VIEWER_UID);
    $this->travel(14)->minutes();
    authorizeStudy($this, $cookie);
    expect($views()->count())->toBe(1);
});

it('does not serve images when the view cannot be audited', function () {
    $cookie = viewerCookie($this);
    UserAuditLog::creating(fn () => throw new RuntimeException('audit store down'));

    authorizeStudy($this, $cookie)->assertServerError();
    authorizeStudy($this, $cookie)->assertServerError();
    UserAuditLog::flushEventListeners();
});
