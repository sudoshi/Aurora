# Aurora OpenAPI Specification

`backend/public/docs/openapi.yaml` is an OpenAPI 3.0 description of every `/api/*`
route. Use the [generated YAML](../../backend/public/docs/openapi.yaml) and the parity test for the current operation count. [Scribe](https://scribe.knuckles.wtf/laravel) generates it
from the Laravel routes, controllers and validation rules.

> **Research Use Only.** The Aurora API is not for diagnostic or clinical
> decision-making use.

## After changing a route, controller or validation rule

Run from `backend/` with development packages installed:

```bash
php tests/openapi/generate.php      # rewrite public/docs/openapi.yaml
vendor/bin/pest tests/openapi       # check it, then commit both changes
```

To check that the file is current without writing it, run
`php tests/openapi/generate.php --check`. It exits 1 if the file is out of date.

Neither command calls an endpoint, reads `.env`, or needs a database, Redis or network.
Use the script rather than `php artisan scribe:generate`, whose output varies between runs.

## What the test checks

- Every registered API route is documented, and nothing else is.
- Each operation's security matches the route's middleware.
- The list of routes that need no credentials has not changed. If you add a public
  route on purpose, add it to the list in `OpenApiParityTest.php`.
- Operation IDs are unique, path parameters are declared, and responses are valid.
- Scribe's response calls stay off. They execute every endpoint, including writes.
  An empty `only` list does not disable them; it selects all routes.
- Every operation describes a success response, except the AI proxy, whose status comes
  from the AI service, and `POST /api/imaging/studies/auto-link`, which always fails.
- Every non-GET controller method that reads input has a documented request body.
- No example looks like a credential or a person's details.
- The committed file is identical to a fresh generation.

`tests/openapi` is not part of the default PHPUnit suites, so CI must run it by path.

## Authentication

| Scheme in the spec | Used by | Credential |
|---|---|---|
| `default` | Almost all routes | Sanctum token from `POST /api/auth/login`, sent as `Authorization: Bearer {token}` |
| `mmePeer` | `POST /api/mme/v1/match` | `X-Auth-Token` issued to a Matchmaker Exchange peer |
| `imagingViewer` | `GET /api/imaging/viewer-authorization/{studyUid}` | Cookie from `POST /api/imaging/viewer-session` |
| `metricsToken` | `GET /api/metrics` | Dedicated bearer token. Outside local testing a missing configured token disables the endpoint. The beta exposes it only to the private network. |

Role and permission requirements appear in each operation's description. Checks made
inside controllers and policies do not.

## Where responses come from

`ResponseReader.php` reads statuses, messages and simple bodies from each controller's
source. `CoreSchemas.php` holds hand-written types for the access, settings, case,
session and upload workflows, and the four request bodies that have no validation rules
Scribe can read. If a typed model or formatter gains a field, generation fails and names
it: add its type to `CoreSchemas.php` and regenerate.

## Known gaps

- Outside the core workflows, response fields may have no type, and data that comes from
  a query or service is shown as an empty schema (`{}`).
- Statuses computed at run time fall under `default`, for example when AI extraction of
  an imaging study fails.
- Newly created records omit columns left to their database default, so only `id` is
  marked required on records.
- Query parameters appear only where a controller validates them.
- Many summaries are derived from controller and method names. Add a docblock to the
  controller method to improve one.
