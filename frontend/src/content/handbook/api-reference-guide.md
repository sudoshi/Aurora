---
id: api-reference-guide
title: API reference guide
section: Administration and security
order: 1060
status: available
summary: Structure, authentication schemes, error envelopes, and parity-tested OpenAPI 3.0 specification for Aurora's REST API.
---

## Purpose

Aurora exposes a JSON REST API under `/api/*` consumed by the React web application, automated tests, and authorized institutional integrations. The complete machine-readable specification lives in `backend/public/docs/openapi.yaml` (OpenAPI 3.0, generated deterministically from Laravel routes, controllers, and validation rules and enforced by parity tests).

## Using it

1. Read `backend/public/docs/openapi.yaml` to inspect all documented `/api/*` paths, request parameters, and authentication schemes.
2. Authenticate with `POST /api/auth/login` to obtain a Sanctum bearer token and pass it in `Authorization: Bearer <token>` on subsequent requests.
3. Capture the `X-Request-Id` response header whenever debugging or reporting an API failure so operators can correlate backend and AI service logs.
4. After changing any Laravel route, controller, or validation rule, regenerate and verify the specification from `backend/` using `php tests/openapi/generate.php` and `vendor/bin/pest tests/openapi`.

## Data

- **Specification artifact:** `backend/public/docs/openapi.yaml` (currently documenting 293 operations across all registered `/api/*` routes).
- **Documentation and generator scripts:** `docs/api/openapi.md`, `backend/tests/openapi/generate.php`, and the Pest parity suite in `backend/tests/openapi/`.
- **Authentication schemes defined in the OpenAPI specification (`docs/api/openapi.md`):**

| Scheme | Routes covered | Credential mechanism |
|---|---|---|
| `default` | Almost all `/api/*` routes | Sanctum bearer token (`Authorization: Bearer {token}`) from `POST /api/auth/login` |
| `mmePeer` | `POST /api/mme/v1/match` | Peer-issued `X-Auth-Token` header (`AuthenticateMmePeer`) |
| `imagingViewer` | `GET /api/imaging/viewer-authorization/{studyUid}` | Short-lived HttpOnly cookie issued by `POST /api/imaging/viewer-session` |
| `metricsToken` | `GET /api/metrics` | Dedicated bearer token (`services.metrics.token`); disabled outside local/testing when unset |

## Method

### Standard error envelope (`backend/bootstrap/app.php`)

Global exception renderers normalize API errors under `/api/*` (or requests expecting JSON) into a consistent envelope:

```text
{
  "success": false,
  "message": "<human-readable summary>",
  "errors":  null | { "<field>": ["<validation message>", ...] }
}
```

- Missing Eloquent models (`ModelNotFoundException`) return HTTP 404 with `"Resource not found."`.
- Validation failures (`ValidationException`) return HTTP 422 with field-level `errors`.
- Unauthenticated requests return HTTP 401 (`"Unauthenticated."`) and authorization failures return HTTP 403 (`"Forbidden."`).
- Unhandled server exceptions return HTTP 500 with `"An unexpected error occurred."` whenever `app.debug` is false or the environment is `production` or `beta`, suppressing internal stack traces.

### Deterministic OpenAPI generation and parity enforcement

Rather than running `php artisan scribe:generate` directly (whose output can vary between runs), Aurora generates `backend/public/docs/openapi.yaml` via `php tests/openapi/generate.php` without making live HTTP calls or needing a running database or Redis instance. `php tests/openapi/generate.php --check` exits with code 1 if the committed YAML drifts from the live routes. The parity test suite (`vendor/bin/pest tests/openapi`) verifies that:

- Every registered `/api/*` route is documented and no undocumented route exists.
- Each operation's declared security scheme matches its route middleware, and the unauthenticated public route allowlist has not changed unexpectedly.
- Operation IDs are unique, path parameters are declared, non-GET input handlers declare request bodies, and no example resembles a credential or person's identifying details.

### Correlation and rate limiting

`RequestId` middleware prepends an `X-Request-Id` header (sanitizing upstream values to `[A-Za-z0-9._-]` up to 64 characters or generating a UUID) and shares `request_id` into log context. Public and sensitive endpoints apply explicit rate limits (`throttle:5,1` on login, `throttle:3,1` on registration, `throttle:20,1` on OIDC, `throttle:10,1` on avatar uploads, `throttle:60,1` on Beacon variant queries and Prometheus metrics, `throttle:6000,1` on Nginx imaging viewer subrequests, and `throttle:api` across authenticated clinical endpoints).

## Interpretation

The OpenAPI specification is a structural contract for routes, authentication schemes, and core workflow schemas; it is marked Research Use Only and is not intended for diagnostic or clinical decision-making. Where a controller returns dynamic database or AI service payloads outside `CoreSchemas.php`, the response schema may appear as a generic object (`{}`) even though the endpoint returns structured JSON at runtime.

## Limits

- Role and permission checks enforced inside controllers or Laravel policies (`CasePolicy`, `ChannelPolicy`) are not automatically expressed in the OpenAPI `security` block; only route middleware security schemes and prose descriptions appear.
- Outside core workflows typed in `CoreSchemas.php`, response fields may be untyped (`{}`), newly created records only mark `id` as required, and query parameters appear only where explicitly validated by the controller.
- `tests/openapi` is not included in the default PHPUnit suite and must be invoked explicitly by path (`vendor/bin/pest tests/openapi`).
- FastAPI AI endpoints (`/api/ai/*`) are proxied through Laravel (`AiProxyController`) and therefore inherit runtime status codes rather than full static response schemas in `openapi.yaml`.

## Access and audit

Every authenticated API route runs through `auth:sanctum`, `RequireAssignedAccount`, and `throttle:api`, and clinical, genomic, imaging, rare-disease, and Commons route groups additionally record `phi.access` / `phi.write` rows via `audit.phi:*`. Public endpoints are strictly limited to `/api/health`, `/api/health/ready`, `/api/auth/login`, `/api/auth/providers`, and (when enabled in connected mode) `/api/auth/register`, `/api/auth/oidc/*`, `/api/beacon/*`, and `/api/mme/v1/match`.

Related pages: [Accounts and sign-in](/handbook/accounts-and-sign-in), [Roles and permissions](/handbook/roles-and-permissions), [Audit log](/handbook/audit-log), [System health and metrics](/handbook/system-health-and-metrics).

## Implementation sources

- `docs/api/openapi.md` (generation workflow, authentication schemes, and known gaps)
- `backend/public/docs/openapi.yaml` (generated OpenAPI 3.0 specification)
- `backend/routes/api.php` (registered `/api/*` routes and middleware groups)
- `backend/bootstrap/app.php` (API exception envelope and global middleware)
- `backend/app/Http/Middleware/RequestId.php` (`RequestId`)
