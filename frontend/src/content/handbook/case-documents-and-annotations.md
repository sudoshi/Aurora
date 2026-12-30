---
id: case-documents-and-annotations
title: Case documents and annotations
section: Case review
order: 250
route: /cases
status: available
summary: Attaches uploaded files, structured record annotations, and threaded clinical discussions to a team-scoped case.
---

## Purpose

Case documents, annotations, and threaded discussions allow a multidisciplinary team to assemble supporting evidence (such as external pathology or radiology PDFs), anchor focused commentary to specific patient records, and hold structured pre-meeting discussions within the access boundary of a single case.

## Using it

1. Open an accessible case from `Cases` and switch between `Overview`, `Discussion`, `Decisions`, `Documents`, `Annotations`, and `Team`.
2. On `Documents`, click `Upload document`, choose a file up to 50 MB, select its type (`pathology_report`, `radiology`, `genomic`, `clinical_note`, `external`, or `other`), and add an optional description.
3. Click `Download` beside any document to save it as an attachment, or click `Delete` if you are the uploader, the case creator, or an administrator.
4. On `Annotations`, add an annotation tied to a clinical domain and optional record anchor (`type` and `id`).
5. On `Discussion`, start a thread (`Post comment`) or reply (`Post reply`) to an existing post; use `Attach files` to attach files up to 10 MB to your comment (if an upload fails after the comment posts, retry with `Attach again` or discard pending files with `Leave them out`), and click any attached filename to download it. Comments optionally anchor to a clinical `domain` and `record_ref` and surface in the linked patient's `Team activity` panel (`Ctrl+Shift+C`).

## Data

### Case documents (`app.case_documents`)

| Column | Constraints / values | Notes |
|---|---|---|
| `case_id`, `uploaded_by` | Foreign keys (`app.cases`, `app.users`) | Scoped to the parent case. |
| `filename`, `filepath`, `mime_type`, `size` | Stored on the Laravel `local` disk under `case-documents/{case_id}` | Maximum uploaded file size: `51,200 KB` (50 MB). |
| `document_type` | Required: `pathology_report`, `radiology`, `genomic`, `clinical_note`, `external`, or `other` | Classifies the attachment. |
| `description` | Optional string, max 1,000 characters | Free-text summary of the file. |

### Case annotations (`app.case_annotations`)

| Column | Constraints / values | Notes |
|---|---|---|
| `case_id`, `user_id` | Foreign keys | Ordered by `created_at DESC`. |
| `domain` | Required: `condition`, `medication`, `procedure`, `measurement`, `observation`, `imaging`, `genomic`, or `general` | Identifies the clinical domain. |
| `record_ref` | Optional string, max 255 characters | Reference string for the target record. |
| `content` | Required string, max 5,000 characters | Annotation body. |
| `anchored_to` | Optional object `{type: string, id: integer}` | Structured anchor to an entity. |

### Case discussions (`app.case_discussions`) and discussion attachments (`app.discussion_attachments`)

`app.case_discussions` stores `case_id`, `patient_id` (copied automatically from the case so comments appear in the patient record), `user_id`, optional `parent_id` (validated to belong to the same `case_id`), optional `domain` (`condition`, `medication`, `procedure`, `measurement`, `observation`, `genomic`, `imaging`, or `general`), optional `record_ref` (validated by `ValidRecordRef`), and `content` (required, max 5,000 characters). Listing returns top-level threads (`parent_id IS NULL`) ordered by `created_at ASC` with nested `replies` and `attachments`.

`app.discussion_attachments` stores `discussion_id`, `filename`, `filepath` (hidden from JSON responses; stored on the `local` disk under `case-discussions/{case_id}`), `mime_type`, and `size` (max `10,240 KB` / 10 MB). Allowed MIME types match Commons (`AttachmentController::ALLOWED_MIMES`: `image/jpeg`, `image/png`, `image/gif`, `image/webp`, `application/pdf`, `text/plain`, `text/csv`, `application/json`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, and `application/vnd.openxmlformats-officedocument.wordprocessingml.document`).

## Method

- Document uploads persist raw file bytes via `Storage::disk('local')` under `case-documents/{case_id}` and record original filename, detected MIME type, and byte size.
- Document downloads (`GET /api/documents/{document}/download`) check `CasePolicy::view` on the parent case and stream the file as a forced attachment with `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store` so uploaded HTML or SVG files never execute in the application origin.
- Deleting a document (`DELETE /api/documents/{document}`) requires `CasePolicy::view` plus either matching `uploaded_by` or `CasePolicy::delete` (case owner or administrator), then removes both the file on the `local` disk and the database row.
- Threaded discussions verify that any supplied `parent_id` belongs to the exact `case_id` being posted to, returning Hypertext Transfer Protocol (HTTP) status 422 on cross-case reply attempts, and copy `patient_id` from the case so patient-scoped `GET /api/patients/{patient}/collaboration` returns visible case discussions alongside flags and tasks.
- Discussion attachments (`POST /api/discussions/{discussion}/attachments`, `DiscussionAttachmentController::store`) authorize `CasePolicy::view` on the parent case, verify that the caller authored the target comment (`comment.user_id === user.id`, else HTTP 403), validate `file|max:10240` and membership in `AttachmentController::ALLOWED_MIMES` (else HTTP 422), store bytes on the `local` disk under `case-discussions/{case_id}`, and delete the stored file if database insertion fails. Downloads (`GET /api/discussion-attachments/{attachment}/download`) authorize `CasePolicy::view` on the discussion's case and stream as a forced attachment with `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.

## Interpretation

All documents, annotations, and discussions inside a case are strictly team-scoped: only users who pass `CasePolicy::view` for the parent case can list, view, download, or create them, and document deletion is further restricted to the uploader, case owner, or administrator. Case comments also appear in the linked patient's `Team activity` panel for users who have access to that case.

## Limits

- **No file-type whitelist or malware scan on case documents.** `CaseDocumentController::store` validates only `file|max:51200` (50 MB) without restricting MIME types or extensions (mitigated on download by forced attachment disposition and `nosniff`). Discussion comment attachments (`DiscussionAttachmentController::store`) enforce the 10-type `AttachmentController::ALLOWED_MIMES` allowlist and a 10 MB cap, but neither upload path runs an antivirus scan.
- **No edit or delete endpoints for annotations, discussions, or discussion attachments.** Annotations, discussion posts, and files attached to discussion comments are append-only through the API; attaching files is restricted to the comment author, and `record_ref` on annotations is validated only as a string (not via `ValidRecordRef`, whereas `CaseDiscussionController::store` validates `record_ref` with `ValidRecordRef`).

## Access and audit

All endpoints require `auth:sanctum`, `RequireAssignedAccount`, `CasePolicy::view`, and `audit.phi:cases` (`LogPhiAccess`):

| Method | Endpoint | Rate limit | Audit action |
|---|---|---|---|
| `GET` | `/api/cases/{case}/documents` | `throttle:api` (300/min) | `phi.access` |
| `POST` | `/api/cases/{case}/documents` | `throttle:10,1` (10/min) | `phi.write` |
| `GET` | `/api/documents/{document}/download` | `throttle:api` (300/min) | `phi.access` |
| `DELETE` | `/api/documents/{document}` (uploader, case owner, or admin) | `throttle:api` (300/min) | `phi.write` |
| `GET` / `POST` | `/api/cases/{case}/annotations` | `throttle:api` (300/min) | `phi.access` / `phi.write` |
| `GET` / `POST` | `/api/cases/{case}/discussions` | `throttle:api` (300/min) | `phi.access` / `phi.write` |
| `POST` | `/api/discussions/{discussion}/attachments` (comment author only) | `throttle:20,1` (20/min) | `phi.write` |
| `GET` | `/api/discussion-attachments/{attachment}/download` | `throttle:api` (300/min) | `phi.access` |

Related capabilities: [Cases](/handbook/cases), [Commons channels and threads](/handbook/commons-channels-and-threads), [Flags and tasks](/handbook/flags-and-tasks).

## Implementation sources

- `backend/app/Http/Controllers/CaseDocumentController.php` (`index`, `store`, `download`, `destroy`)
- `backend/app/Http/Controllers/CaseAnnotationController.php` (`index`, `store`)
- `backend/app/Http/Controllers/CaseDiscussionController.php` (`index`, `store`)
- `backend/app/Http/Controllers/DiscussionAttachmentController.php` (`store`, `download`)
- `backend/app/Models/DiscussionAttachment.php` (`DiscussionAttachment`)
- `backend/app/Http/Controllers/Commons/AttachmentController.php` (`ALLOWED_MIMES`)
- `backend/app/Http/Controllers/PatientCollaborationController.php` (`index`)
- `backend/app/Policies/CasePolicy.php` (`view`, `delete`)
- `backend/routes/api.php` (Cases sub-resources route group)
- `frontend/src/features/cases/pages/caseDetail/DocumentsTab.tsx` (`DocumentsTab`, `UploadDialog`, `DeleteDialog`)
- `frontend/src/features/cases/components/CaseAnnotationPanel.tsx` (`CaseAnnotationPanel`)
- `frontend/src/features/cases/components/CaseDiscussionThread.tsx` (`CaseDiscussionThread`, `Composer`)
- `frontend/src/features/cases/components/DiscussionFiles.tsx` (`DiscussionFiles`)
