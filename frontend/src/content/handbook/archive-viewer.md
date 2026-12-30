---
id: archive-viewer
title: Archive viewer
section: Imaging
order: 450
route: /imaging
status: disconnected
summary: Bridges Aurora authentication to an optional OHIF and Orthanc DICOMweb viewer using short-lived encrypted cookies and fail-closed study authorization.
---

## Purpose

The archive viewer lets clinicians inspect raw Digital Imaging and Communications in Medicine (DICOM) image slices in an Open Health Imaging Foundation (OHIF) viewer backed by an Orthanc Picture Archiving and Communication System (PACS) proxy. Because OHIF issues DICOMweb image requests directly from the browser without attaching Aurora's bearer token, Aurora exchanges the signed-in user's Sanctum personal access token for an encrypted, short-lived, path-scoped cookie checked by nginx before every image request.

In the synthetic beta environment, `IMAGING_VIEWER_ENABLED` defaults to `false`, so the external OHIF/Orthanc viewer overlay is `disconnected`.

## Using it

1. Open a study page from `Imaging` (`Medical imaging`) when an image archive overlay is deployed.
2. Select the `Images` tab (shown only once the study is indexed); Aurora establishes a short-lived viewer session in the background.
3. Inspect DICOM series and slices in the viewer; if your session expires after 15 minutes or you sign out or change your password, image requests stop until you re-establish a viewer session.
4. When no images are stored or the viewer overlay is disconnected (as in synthetic beta), the `Images` tab is hidden or reports that the imaging viewer is not connected while `Measurements`, `Segmentations`, `Features`, and `Metadata` remain readable.

## Data

### Configuration (`backend/config/imaging_viewer.php`)

- `imaging_viewer.enabled`: boolean from `IMAGING_VIEWER_ENABLED` (default `false`).
- `imaging_viewer.session_minutes`: `15` minutes (cookie lifetime and audit-deduplication window).

### Viewer cookie (`aurora_imaging`)

| Attribute | Value |
|---|---|
| Cookie name | `aurora_imaging` |
| Encryption | Laravel `Crypt::encryptString` JSON payload: `{purpose: "imaging-viewer", user: user_id, token: personal_access_token_id, expires: unix_timestamp}` |
| `Path` | `/orthanc/` (never sent to unrelated routes) |
| `HttpOnly`, `SameSite`, `Secure` | `HttpOnly = true`, `SameSite = Strict`, `Secure = true` on HTTPS or production |
| Expiration | `15` minutes |

## Method

### Step 1: Issuing a viewer session (`POST /api/imaging/viewer-session`)

1. If `imaging_viewer.enabled` is `false`, returns Hypertext Transfer Protocol (HTTP) status 404 (`"The imaging viewer is not connected."`).
2. Verifies the caller authenticated with a `PersonalAccessToken` (returns HTTP 403 otherwise).
3. Encrypts `{purpose, user, token, expires}` via `ImagingViewerSession::issue` and returns HTTP 204 with the `aurora_imaging` cookie.

### Step 2: Per-request study authorization (`GET /api/imaging/viewer-authorization/{studyUid}`)

Configured as an nginx `auth_request` subrequest before proxying `/orthanc/*` requests (`studyUid` restricted to `[0-9.]+`):

```text
Authorization checks (evaluated in order):
  1. imaging_viewer.enabled = false                         -> HTTP 403
  2. Cookie missing, invalid, wrong purpose, or expired     -> HTTP 401
  3. Linked PersonalAccessToken deleted, expired, wrong user,
     or user.is_active = false                              -> HTTP 401
  4. No row in clinical.imaging_studies with study_uid      -> HTTP 403
  5. Fail-closed audit write (1 row per user + study per 15 min)
  6. All checks pass                                        -> HTTP 204
```

### Fail-closed audit logging (`auditView`)

Because loading a single computed tomography (CT) series triggers hundreds of HTTP frame requests, `ImagingViewerController::auditView` deduplicates audit rows using cache key `imaging-viewer-audit:{user_id}:{study_uid}` (15-minute TTL) guarded by a 10-second `Cache::lock` (`block(5)`). Unlike `LogPhiAccess` (which swallows audit write errors), `auditView` fails closed: if writing to `app.user_audit_logs` (`feature = 'imaging-viewer'`, `action = 'phi.access'`, `metadata = {study_uid}`) fails, the exception prevents HTTP 204 and blocks image delivery.

## Interpretation

Because the viewer cookie references the underlying Sanctum `PersonalAccessToken` identifier, logging out, revoking the token, deactivating the account, or changing password immediately invalidates active viewer cookies before their 15-minute expiry. Restricting authorization to `study_uid` values registered in `clinical.imaging_studies` prevents access to unrelated studies residing on a shared Orthanc PACS.

## Limits

- **Disconnected in synthetic beta.** `IMAGING_VIEWER_ENABLED` defaults to `false`, so `POST /api/imaging/viewer-session` returns HTTP 404 and `authorizeStudy` returns HTTP 403 until the imaging viewer deployment overlay is enabled.
- `authorizeStudy` validates study registration in `clinical.imaging_studies` under Aurora's open clinical workspace model (it does not require case-team membership).
- Cookie issuance requires a Sanctum `PersonalAccessToken`; session-only cookie authentication without a bearer token receives HTTP 403.

## Access and audit

| Method | Endpoint | Middleware / rate limit | Audit behavior |
|---|---|---|---|
| `POST` | `/api/imaging/viewer-session` | `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300/min), `audit.phi:imaging` | `phi.write` (`feature = imaging`) |
| `GET` | `/api/imaging/viewer-authorization/{studyUid}` | Public nginx `auth_request` target, `throttle:6000,1` (6,000/min), authenticated via `aurora_imaging` cookie | Fail-closed `phi.access` (`feature = imaging-viewer`, 1 row per user/study per 15 min) |

Related capabilities: [Imaging studies](/handbook/imaging-studies), [Audit log](/handbook/audit-log), [Data handling and threat model](/handbook/data-handling-and-threat-model).

## Implementation sources

- `backend/app/Http/Controllers/ImagingViewerController.php` (`COOKIE`, `store`, `authorizeStudy`, `auditView`)
- `backend/app/Services/Imaging/ImagingViewerSession.php` (`PURPOSE`, `issue`, `resolve`)
- `backend/config/imaging_viewer.php` (`enabled`, `session_minutes`)
- `backend/routes/api.php` (Imaging viewer authorization and session routes)
- `frontend/src/features/imaging/pages/ImagingStudyPage.tsx` (`ImagingStudyPage`)
- `frontend/src/features/imaging/components/OhifViewer.tsx` (`OhifViewer`)
- `frontend/src/features/imaging/components/NoImages.tsx` (`NoImages`)
