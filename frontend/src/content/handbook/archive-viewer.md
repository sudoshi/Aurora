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

In synthetic beta deployments (`beta.synthetic = true`), the viewer overlay is off unless the operator connects it (`IMAGING_VIEWER_ENABLED = true`, set via `BETA_IMAGING_ENABLED=true` in the beta deployment). When connected on a synthetic deployment, Aurora maps 12 synthetic studies to 12 public, de-identified scans from The Cancer Imaging Archive (TCIA) via `ExampleScans` (`backend/resources/imaging/example-scans.json`); each scan belongs to a different person and opens read-only without saving drawn measurements.

## Using it

1. Open a study page from `Imaging` (`Medical imaging`) when an image archive overlay is deployed.
2. Select the `Images` tab (shown when the study is indexed, or on a synthetic site with the viewer enabled when the study maps to one of the 12 public example scans); Aurora establishes a short-lived viewer session in the background.
3. Inspect DICOM series and slices in the viewer; when viewing an example scan, read the `Example scan from a different person.` warning banner noting what the scan depicts, its TCIA source, and its license, and remember that measurements drawn on an example scan are not saved.
4. If your session expires after 15 minutes or you sign out or change your password, image requests stop until you re-establish a viewer session.
5. On studies without stored images or an example scan, or when the viewer overlay is disabled, the `Images` tab is hidden or reports that no images are stored while `Measurements`, `Segmentations`, `Features`, and `Metadata` remain readable.

## Data

### Configuration (`backend/config/imaging_viewer.php`)

- `imaging_viewer.enabled`: boolean from `IMAGING_VIEWER_ENABLED` (default `false`).
- `imaging_viewer.session_minutes`: `15` minutes (cookie lifetime and audit-deduplication window).

### Example scans catalog (`backend/resources/imaging/example-scans.json`)

When both `beta.synthetic` and `imaging_viewer.enabled` are `true` (`ExampleScans::enabled`), `ImagingFormatter::formatStudy` attaches an `example_scan` object (`study_instance_uid`, `shows`, `collection`, `source_url`, `license`, `license_url`) for 12 mapped synthetic studies (`illustrates` -> `scan`) drawn from 7 public TCIA collections (`CMB-BRCA`: 4, `CMB-LCA`: 3, `CMB-CRC`: 1, `TCGA-BRCA`: 1, `TCGA-KIRC`: 1, `Vestibular-Schwannoma-SEG`: 1, `CPTAC-LUAD`: 1; licensed under CC BY 4.0 or CC BY 3.0). Pancreas records have no example scan, and all other synthetic studies return `example_scan = null`.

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
  4. Study allowlist check:
     - When beta.synthetic = true:
         ExampleScans::contains(studyUid) is false          -> HTTP 403
     - Otherwise:
         No row in clinical.imaging_studies with study_uid  -> HTTP 403
  5. Fail-closed audit write (1 row per user + study per 15 min)
  6. All checks pass                                        -> HTTP 204
```

In the optional synthetic-beta imaging gateway (`docker/beta/pacs.Dockerfile` and `docker/beta/pacs/default.conf.template`), nginx also compiles the same 12 `scan` UIDs from `example-scans.json` into a `$listed` map, permits only `GET` requests, rejects unlisted UIDs with HTTP 403, and rewrites `/dicom-web/studies` query parameters to `StudyInstanceUID=$study` so a fault in Aurora cannot open unrelated studies on a shared Orthanc archive. In the browser, `StudyImages` renders `OhifViewer` without `studyId` for example scans so measurements drawn in OHIF cannot be saved to the synthetic patient record.

### Fail-closed audit logging (`auditView`)

Because loading a single computed tomography (CT) series triggers hundreds of HTTP frame requests, `ImagingViewerController::auditView` deduplicates audit rows using cache key `imaging-viewer-audit:{user_id}:{study_uid}` (15-minute TTL) guarded by a 10-second `Cache::lock` (`block(5)`). Unlike `LogPhiAccess` (which swallows audit write errors), `auditView` fails closed: if writing to `app.user_audit_logs` (`feature = 'imaging-viewer'`, `action = 'phi.access'`, `metadata = {study_uid}`) fails, the exception prevents HTTP 204 and blocks image delivery.

## Interpretation

Because the viewer cookie references the underlying Sanctum `PersonalAccessToken` identifier, logging out, revoking the token, deactivating the account, or changing password immediately invalidates active viewer cookies before their 15-minute expiry. Restricting authorization to `study_uid` values registered in `clinical.imaging_studies` (or, on a synthetic site, exclusively to the 12 listed example scan UIDs in `ExampleScans` and the `pacs` gateway) prevents access to unrelated studies residing on a shared Orthanc PACS. When an example scan is shown on a synthetic study, its images belong to a different person; the study's reports and recorded measurements remain synthetic.

## Limits

- **Off unless connected by the operator.** `IMAGING_VIEWER_ENABLED` defaults to `false` (`BETA_IMAGING_ENABLED=true` enables it in the beta deployment), so `POST /api/imaging/viewer-session` returns HTTP 404 and `authorizeStudy` returns HTTP 403 unless the operator connects the viewer overlay.
- **Example scans are illustrative only.** When the viewer overlay is enabled on a synthetic site, only 12 synthetic studies open a public TCIA scan (each from a different person, labeled `Example scan from a different person.`); pancreas records have none, all other studies show no stored images, reports and measurements stay synthetic, measurements drawn on an example scan are not saved, and adding or indexing studies from an archive remains off in synthetic beta.
- `authorizeStudy` validates study registration under Aurora's open clinical workspace model (it does not require case-team membership).
- Cookie issuance requires a Sanctum `PersonalAccessToken`; session-only cookie authentication without a bearer token receives HTTP 403.

## Access and audit

| Method | Endpoint | Middleware / rate limit | Audit behavior |
|---|---|---|---|
| `POST` | `/api/imaging/viewer-session` | `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300/min), `audit.phi:imaging` | `phi.write` (`feature = imaging`) |
| `GET` | `/api/imaging/viewer-authorization/{studyUid}` | Public nginx `auth_request` target, `throttle:6000,1` (6,000/min), authenticated via `aurora_imaging` cookie | Fail-closed `phi.access` (`feature = imaging-viewer`, 1 row per user/study per 15 min) |

Related capabilities: [Imaging studies](/handbook/imaging-studies), [Audit log](/handbook/audit-log), [Data handling and threat model](/handbook/data-handling-and-threat-model).

## Implementation sources

- `backend/app/Http/Controllers/ImagingViewerController.php` (`COOKIE`, `store`, `authorizeStudy`, `auditView`)
- `backend/app/Services/Imaging/ExampleScans.php` (`enabled`, `forStudy`, `contains`)
- `backend/resources/imaging/example-scans.json`
- `backend/app/Services/Imaging/ImagingViewerSession.php` (`PURPOSE`, `issue`, `resolve`)
- `backend/config/imaging_viewer.php` (`enabled`, `session_minutes`)
- `backend/routes/api.php` (Imaging viewer authorization and session routes)
- `docker/beta/pacs.Dockerfile`
- `docker/beta/pacs/default.conf.template`
- `frontend/src/features/imaging/pages/ImagingStudyPage.tsx` (`ImagingStudyPage`)
- `frontend/src/features/imaging/components/StudyImages.tsx` (`StudyImages`, `ExampleScanNotice`)
- `frontend/src/features/imaging/lib/images.ts` (`hasImages`)
- `frontend/src/features/imaging/components/OhifViewer.tsx` (`OhifViewer`)
- `frontend/src/features/imaging/components/NoImages.tsx` (`NoImages`)
