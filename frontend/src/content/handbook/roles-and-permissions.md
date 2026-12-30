---
id: roles-and-permissions
title: Roles and permissions
section: Administration and security
order: 1010
route: /admin/roles
status: available
summary: Spatie role-based access control across Aurora's seeded clinical and administrative roles, permission domains, and object policies.
---

## Purpose

Aurora combines role-based access control (RBAC) through Spatie Laravel Permission (on the `sanctum` guard) with object-level Laravel policies (`CasePolicy` and `ChannelPolicy`) and an open clinical workspace design (decision D1 in `docs/security/threat-model.md`). Administrators use `Roles and permissions` to inspect seeded roles, create custom roles, and assign granular permissions.

## Using it

1. Open `Administration` from the left sidebar and open `Roles and permissions` (requires `super-admin`).
2. On the `Roles` tab, inspect each role's user count and assigned permissions, or switch to the `Permissions` tab to review the permissions matrix across roles.
3. Click `New role` to create a custom role with a unique name and selected permissions.
4. Edit any non-`super-admin` role's permissions (or rename or delete custom roles).
5. Assign roles to individual accounts under `Users` in `Administration` by clicking a user's name to open their roles and derived permissions drawer.

## Data

- **`roles` and `permissions` (Spatie Permission, `guard_name = 'sanctum'`):** named roles, dot-delimited permission strings (grouped by prefix before the first `.` in `RoleController::permissions`), `model_has_roles`, and `role_has_permissions`.
- **Seeded roles (`SuperuserSeeder::ROLES`):** nine roles are seeded for Aurora:
  - `super-admin`
  - `admin`
  - `department_head`
  - `attending`
  - `fellow`
  - `resident`
  - `nurse_coordinator`
  - `data_analyst`
  - `observer`
- **Default fingerprint permission matrix (`FingerprintPermissionSeeder::grantDefaults`):**

| Seeded role | Default fingerprint permissions |
|---|---|
| `super-admin`, `admin` | `fingerprint.search`, `fingerprint.view`, `fingerprint.encode`, `fingerprint.assess`, `fingerprint.admin` |
| `attending`, `fellow`, `resident` | `fingerprint.search`, `fingerprint.view`, `fingerprint.encode`, `fingerprint.assess` |
| `department_head`, `nurse_coordinator`, `data_analyst` | `fingerprint.search`, `fingerprint.view` |
| `observer` | None |

## Method

Authorization operates at three layers:

1. **Route middleware (`backend/bootstrap/app.php` and `backend/routes/api.php`):**
   - `role:admin|super-admin` gates `/api/admin/users*`, `/api/admin/user-audit*`, and `/api/admin/system-health*`.
   - `role:super-admin` gates `/api/admin/roles*`, `/api/admin/auth-providers*`, `/api/admin/ai-providers*`, and `PATCH /api/app-settings`.
   - Permission middleware (`permission:fingerprint.*`) gates similarity and fingerprint endpoints.
2. **Open clinical workspace (D1):** signed-in active clinical users share access to the patient roster, timelines, laboratory trends, imaging metadata, genomic variants, and diagnostic odysseys, paired with per-request PHI audit logging (`audit.phi:*`).
3. **Object policies (`AppServiceProvider::boot`):**
   - `CasePolicy` restricts clinical case viewing, editing, team changes, annotations, documents, and decisions to case creators, case team members, and administrators. Within a case team (`app.case_team_members`), non-admin users with `role = 'observer'` are blocked by `DecisionController::isObserver` (HTTP 403) from proposing, editing, voting on, or finalizing decisions and are excluded from `Awaiting your vote` in `WorkspaceOverviewService::overview`, while retaining read access and follow-up task access under `CasePolicy::view`. Administrators (`admin` and `super-admin`) are exempt from observer restrictions.
   - `ChannelPolicy` allows any signed-in user to view `public` Commons channels, restricts `private` and direct-message channels to listed members, and restricts channel updates and private invitations to channel `owner` or `admin` members.

In `RoleController`, `super-admin` permissions are managed automatically and cannot be manually overwritten through `PUT /api/admin/roles/{role}`. Deleting or renaming is blocked for all 13 built-in and seeded role names in `RoleController::PROTECTED` (`super-admin`, `admin`, `researcher`, `data-steward`, `mapping-reviewer`, `viewer`, `department_head`, `attending`, `fellow`, `resident`, `nurse_coordinator`, `data_analyst`, and `observer`).

## Interpretation

Holding a clinical role such as `attending` or `nurse_coordinator` grants access to shared patient records under the open clinical workspace model, but does not automatically grant access to restricted cases or private Commons channels unless the user is added to that case team or channel. Conversely, holding `admin` grants user-management, audit-log, and system-health access, while role definitions, AI providers, authentication providers, and application settings require `super-admin`.

## Limits

- Patient-level compartmentalization by department, care team, or encounter is not implemented (open clinical workspace D1); institutions requiring per-patient chart barriers must address that before deploying with real patient records.
- Deleting a patient flag, task, or HPO phenotype feature requires either the record creator or an `admin` or `super-admin` role; see [Flags and tasks](/handbook/flags-and-tasks) and [Phenotype capture (HPO)](/handbook/phenotype-capture-hpo).

## Access and audit

- All `/api/admin/roles*` endpoints require Sanctum authentication, `RequireAssignedAccount`, and `role:super-admin`.
- `GET /api/admin/users/roles` (for populating user-role dropdowns) is accessible to `role:admin|super-admin`.
- `GET /api/app-settings` is readable by any authenticated user; `PATCH /api/app-settings` requires `role:super-admin`.

Related pages: [Accounts and sign-in](/handbook/accounts-and-sign-in), [Audit log](/handbook/audit-log), [Data handling and threat model](/handbook/data-handling-and-threat-model).

## Implementation sources

- `backend/app/Http/Controllers/Admin/RoleController.php` (`RoleController`)
- `backend/app/Http/Controllers/Admin/AppSettingsController.php` (`AppSettingsController`)
- `backend/app/Http/Controllers/DecisionController.php` (`isObserver`)
- `backend/app/Services/WorkspaceOverviewService.php` (`overview`)
- `backend/database/seeders/SuperuserSeeder.php` (`SuperuserSeeder::ROLES`)
- `backend/database/seeders/FingerprintPermissionSeeder.php` (`FingerprintPermissionSeeder::grantDefaults`)
- `backend/app/Providers/AppServiceProvider.php` (`Gate::policy`)
- `backend/bootstrap/app.php` (middleware aliases `role`, `permission`, `role_or_permission`)
- `backend/routes/api.php` (admin role and app-settings routes)
- `frontend/src/features/administration/pages/RolesPage.tsx` (`RolesPage`)
- `frontend/src/features/administration/components/PermissionMatrix.tsx`
- `frontend/src/features/administration/components/RoleModal.tsx`
- `frontend/src/features/administration/components/UserDrawer.tsx`
