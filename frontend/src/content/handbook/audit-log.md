---
id: audit-log
title: Audit log
section: Administration and security
order: 1020
route: /admin/user-audit
status: available
summary: Per-request PHI read/write audit logging, login tracking, discovery disclosure audit entries, and administrator audit querying.
---

## Purpose

Because Aurora operates an open clinical workspace for patient, genomic, imaging, and rare-disease records (decision D1), per-request audit logging is the compensating control that records who accessed or modified protected health information (PHI), when, and from which client. Administrators inspect this trail through the user audit endpoints and dashboard to investigate access patterns and support compliance reviews.

## Using it

1. Open `Administration` from the left sidebar and open `Audit log` (requires `admin` or `super-admin`).
2. Inspect sidebar summary cards for `Sign-ins today`, `People active this week`, `Most used features`, and `Latest sign-ins`.
3. Filter events by `Person`, `Action`, date range (`From` and `To`), or click any area link to filter by feature (click `Clear filters` to reset).
4. Open an individual user's `Recent activity` drawer from `Users` and follow `Full audit log` to jump directly to that person's chronological trail.

## Data

All web and console user audit records are stored in `app.user_audit_logs` (`UserAuditLog`):

- `id`, `user_id` (foreign key to `app.users`)
- `action`: `'login'`, `'account_activated'`, `'account_deactivated'`, `'phi.access'`, `'phi.write'`, `'phi_access'` (console disclosure report), or `'api_access'`
- `feature`: route group or workflow identifier (for example `patients`, `genomics`, `imaging`, `odyssey`, `commons`, `admin.users`, `discovery_disclosures`)
- `ip_address` and `user_agent` (truncated to 1,024 characters by `LogPhiAccess`)
- `metadata` (JSON): HTTP `method`, `path`, and `route_params` (with Eloquent models reduced strictly to their primary keys so clinical content is never copied into the audit table)
- `occurred_at` (ISO 8601 timestamp)

In addition, every HTTP request carries a correlation identifier (`X-Request-Id`, up to 64 sanitized characters or a generated UUID) assigned by `RequestId` middleware and shared into Laravel's structured application logs.

## Method

### Per-request PHI auditing (`LogPhiAccess`, alias `audit.phi:<feature>`)

`LogPhiAccess` runs after the controller returns on every route decorated with `audit.phi:*` (covering patients, imaging, imaging viewer sessions, genomics, diagnostic odysseys, and Commons):

1. Checks that the request has an authenticated user and an HTTP status below `400` (successful access).
2. Classifies `GET` and `HEAD` requests as `action = 'phi.access'` and all mutating methods (`POST`, `PUT`, `PATCH`, `DELETE`) as `action = 'phi.write'`.
3. Replaces any bound Eloquent model in `route()->parameters()` with `$model->getKey()` (`routeKeys`) so names, clinical notes, or genomic payloads never enter `metadata`.
4. Writes one `UserAuditLog` row inside a `try/catch` block. Auditing is **best-effort**: if the database write fails (for example due to a poisoned transaction or downed connection), `LogPhiAccess` logs a warning and returns the clinical response intact so auditing never blocks clinical work.

### Login, account status, API activity, and console disclosure auditing

- `AuthController::login` writes `action = 'login'` with IP address and user agent on every successful local sign-in.
- `Admin\UserController::setActive` writes `action = 'account_activated'` or `action = 'account_deactivated'` (`feature = 'admin.users'`, `metadata = {target_user_id}`) with IP address and user agent inside the same database transaction that updates `is_active` and revokes tokens on deactivation.
- `RecordUserActivity` is appended to the `api` middleware group in `backend/bootstrap/app.php` and writes throttled `action = 'api_access'` rows (at most one row per `(user_id, feature, hour)` across `admin.*`, `commons`, and `patients`) for general usage analytics and `top_features` summaries.
- `ReportDiscoveryDisclosuresCommand` writes `action = 'phi_access'`, `feature = 'discovery_disclosures'`, `metadata = {patient_id, source: 'console'}` **fail-closed** before printing the withdrawal report.

### Querying and summary aggregation (`UserAuditController`)

- `GET /api/admin/user-audit` filters by `user_id`, `action`, `feature`, `date_from`, and `date_to` (appending `23:59:59` to `date_to`), sorted newest first with `per_page` clamped to `1..100` (default `50`).
- `GET /api/admin/users/{user}/audit` paginates one user's entries (`per_page` `1..100`, default `25`).
- `GET /api/admin/user-audit/summary` computes `logins_today`, `active_users_week` (distinct `user_id` over the past 7 days), `top_features` (top 10 features with `action = 'api_access'` over the past 7 days), and the 10 most recent `login` rows.

## Interpretation

`phi.access` indicates a successful read of a PHI-bearing route and `phi.write` indicates a successful create, update, or delete. Because `LogPhiAccess` logs only status codes below `400`, rejected requests (unauthorized, forbidden, or validation failures) do not appear in `app.user_audit_logs` and must be investigated in HTTP server or application logs using `X-Request-Id`.

## Limits

- **Every request to a clinical route is audited, including background refreshes.** Because `LogPhiAccess` records every successful HTTP request (`< 400`) hitting an `audit.phi:*` route without distinguishing deliberate clicks from automatic browser polling or background cache refreshes, `app.user_audit_logs` contains many routine rows.
- `LogPhiAccess` is best-effort and swallows database write errors; deployments that require fail-closed clinical access auditing (blocking clinical reads if the audit sink is unavailable) must modify that policy and monitor `PHI access audit write failed` warnings.
- `OidcController::callback` does not currently write a `login` row to `app.user_audit_logs` (unlike local password login).
- `RecordUserActivity` tracks only path prefixes listed in its `FEATURE_MAP` (`admin/*`, `commons`, `patients`) at hourly granularity, so `top_features` in `GET /api/admin/user-audit/summary` does not include features outside that map.
- Audit entries are stored in the same PostgreSQL instance as application data; off-host immutable log shipping and retention schedules are operational responsibilities outside the application.

## Access and audit

All audit query endpoints (`/api/admin/user-audit`, `/api/admin/user-audit/summary`, and `/api/admin/users/{user}/audit`) require Sanctum authentication, `RequireAssignedAccount`, and `role:admin|super-admin`. Audit logs are read-only via the API; no update or delete endpoint exists for `app.user_audit_logs`.

Related pages: [Accounts and sign-in](/handbook/accounts-and-sign-in), [Roles and permissions](/handbook/roles-and-permissions), [Discovery consent and disclosures](/handbook/discovery-consent-and-disclosures), [Data handling and threat model](/handbook/data-handling-and-threat-model).

## Implementation sources

- `backend/app/Http/Middleware/LogPhiAccess.php` (`LogPhiAccess`)
- `backend/app/Http/Middleware/RecordUserActivity.php` (`RecordUserActivity`)
- `backend/app/Http/Middleware/RequestId.php` (`RequestId`)
- `backend/app/Http/Controllers/Admin/UserAuditController.php` (`UserAuditController`)
- `backend/app/Http/Controllers/Admin/UserController.php` (`setActive`)
- `backend/app/Http/Controllers/AuthController.php` (`AuthController::login`)
- `backend/app/Console/Commands/ReportDiscoveryDisclosuresCommand.php` (`ReportDiscoveryDisclosuresCommand`)
- `backend/bootstrap/app.php` (`audit.phi` alias and `RequestId` prepend)
- `backend/routes/api.php` (admin user-audit routes and `audit.phi:*` groups)
- `frontend/src/features/administration/pages/UserAuditPage.tsx` (`UserAuditPage`)
- `frontend/src/features/administration/auditLabels.ts` (`AUDIT_ACTIONS`)
- `frontend/src/features/administration/components/UserDrawer.tsx` (`RecentActivity`)
