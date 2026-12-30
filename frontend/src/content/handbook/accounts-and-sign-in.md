---
id: accounts-and-sign-in
title: Accounts and sign-in
section: Administration and security
order: 1000
route: /admin/users
status: available
summary: Local Sanctum bearer authentication, forced initial password rotation, admin user management, and connected-mode OIDC/SSO provider settings.
---

## Purpose

Aurora controls access through assigned user accounts authenticated by Laravel Sanctum bearer tokens, with optional OpenID Connect (OIDC) single sign-on (SSO) and external directory settings available in connected deployments. In the synthetic beta profile (`beta.synthetic = true`), self-registration, external authentication provider writes, and outbound credential email are disabled so only administrator-assigned local accounts can sign in.

## Using it

1. Sign in with your assigned `Email` and `Password` on the `Sign in` screen (or `Login with Authentik` when OIDC is enabled outside synthetic beta).
2. If your account requires initial password rotation, enter your current password and a new password of at least 8 characters to access the rest of the workspace.
3. Open `Settings` from the bottom of the left navigation. Under `Appearance`, select `Night` (Obsidian) or `Day` (Ceramic). The sign-in page and top bar use the same theme choice in this browser. Other settings include `Profile`, `Account & Security`, `Abby` and `Notifications`.
4. Administrators open `Administration` from the left sidebar (overview showing `Accounts`, `Roles`, `Services needing attention`, `Active AI provider`, links to `Users`, `Roles and permissions`, `Audit log`, `Sign-in providers`, `AI providers`, and `System health`, plus `Application settings` and `Discovery by other institutions`) and open `Users` to search, sort, create (`New user`), edit, or delete accounts; click any user's name to open their roles, derived permissions, `Sign-in` activation controls (`Deactivate account` / `Deactivate now` or `Activate account`), and `Recent activity`.
5. When creating an account in synthetic beta, assign the initial password directly (email delivery is off; the user must change it on first sign-in) and select roles.
6. Super-admins open `Sign-in providers` under `Administration` to inspect `ldap`, `oauth2`, `saml2`, or `oidc` settings (read-only in synthetic beta; editable and testable for `ldap` and `oidc` in connected deployments).
7. Sign out from the account menu to revoke all active Sanctum API tokens for your account.

## Data

- **`app.users`:** `id`, `name`, lowercase `email`, hashed `password`, `phone`, `job_title`, `department`, `organization`, `bio`, `avatar`, `is_active`, `must_change_password`, `last_login_at`, and notification preference fields.
- **`personal_access_tokens` (Laravel Sanctum):** hashed bearer tokens issued on login, OIDC exchange, or password rotation.
- **`auth_provider_settings`:** one row per external provider type (`ldap`, `oauth2`, `saml2`, `oidc`) storing `display_name`, `is_enabled`, `priority`, JSON `settings`, and `updated_by`.
- **`app.user_audit_logs`:** records a `login` event with IP address and user agent on every successful local sign-in, and records `account_activated` and `account_deactivated` events (`feature = 'admin.users'`, `metadata = {target_user_id}`) when an administrator changes account status.

## Method

### Local authentication and token lifecycle

`AuthController::login` validates email and password and delegates to `AuthDriverRegistry::driver('local')`. Unknown emails and wrong passwords return the same error message to prevent account enumeration; deactivated accounts (`is_active = false`) are refused. On success, Aurora issues a Sanctum personal access token (`auth-token`), updates `last_login_at`, and writes a `login` row to `app.user_audit_logs`.

Token lifetime is controlled in `backend/config/sanctum.php`:

- When `AURORA_SYNTHETIC_BETA=true`, Sanctum tokens expire after `720` minutes (12 hours).
- Otherwise, `expiration` is `null` (tokens remain valid until revoked by logout, password change, account deactivation, or admin deletion).

On every protected API and WebSocket broadcast handshake, `RequireAssignedAccount` checks that in synthetic beta mode `is_active` is true and, if `must_change_password` is true, blocks every route except `api/auth/user`, `api/auth/change-password`, and `api/auth/logout`. Changing a password (`AuthService::changePassword`) verifies the current password, rejects reuse of the same password, clears `must_change_password`, revokes all existing tokens, and issues a fresh token. Logging out (`AuthService::logout`) deletes all Sanctum tokens belonging to the user.

### Self-registration and admin provisioning

`POST /api/auth/register` is gated by `RequireConnectedMode` (blocked in synthetic beta) and rate-limited to 3 requests per minute. In connected mode, it generates a 12-character temporary password excluding ambiguous characters (`I`, `l`, `O`, `0`), sets `must_change_password = true`, emails credentials via Resend, and returns an identical message whether or not the email already exists.

Admin user creation (`Admin\UserController::store`) requires passwords of at least 8 characters with mixed case and numbers when not sending a temporary password, forbids `send_temp_password = true` in synthetic beta, enforces `must_change_password = true` on new accounts in synthetic beta, and prevents non-`super-admin` administrators from creating, editing, role-syncing, activating/deactivating, or deleting `super-admin` accounts. Removing `super-admin` from or deleting the last remaining `super-admin` account is rejected.

Account activation and deactivation (`PUT /api/admin/users/{user}/active`, `Admin\UserController::setActive`) accepts a boolean `is_active`. Inside a database transaction, it updates `is_active`, deletes all active Sanctum tokens when `is_active = false` so open sessions terminate immediately while preserving all records authored by the account, and writes `account_activated` or `account_deactivated` to `app.user_audit_logs` (`feature = 'admin.users'`, `metadata = {target_user_id}`). Only a `super-admin` may change the status of a `super-admin` account (HTTP 403 otherwise). Deactivating your own account, the superuser account, or the last active `super-admin` account is rejected with HTTP 422.

### OIDC sign-in and provider management

In connected mode, `OidcController` implements Authorization Code Flow with Proof Key for Code Exchange (PKCE, `S256`, 48-byte random verifier) and a 32-character random `nonce`:

1. `GET /api/auth/oidc/redirect` discovers the provider's authorization endpoint, persists `nonce` and `code_verifier` in `OidcHandshakeStore`, and redirects to the identity provider.
2. `GET /api/auth/oidc/callback` consumes the one-time `state`, exchanges the authorization code at the token endpoint, validates the ID token and `nonce` via `OidcTokenValidator`, reconciles the local user through the `authentik-oidc` driver, revokes prior `auth-token` rows, creates a fresh token, stores a short-lived one-time exchange code, and redirects to `/auth/callback?code=...`.
3. `POST /api/auth/oidc/exchange` consumes the one-time code and returns the Sanctum token and formatted user payload.

`AuthProviderController` masks any settings key matching `/(secret|password|private_key)/i` with the sentinel `__stored__` before returning JSON and ignores `__stored__` or blank values on update so stored secrets are never sent to the browser or overwritten by round-tripped forms. Connection tests are implemented for `ldap` (LDAPv3 bind) and `oidc` (fetching the discovery document); `oauth2` and `saml2` tests return unsupported.

## Interpretation

In synthetic beta deployments, all test accounts are provisioned locally by an administrator, forced to change their initial password on first login, and signed out automatically after 12 hours (`720` minutes). In connected deployments, switching on OIDC adds an SSO button whose label and availability come from `GET /api/auth/providers`.

## Limits

- In synthetic beta mode (`beta.synthetic = true`), self-registration (`/api/auth/register`), OIDC redirect/callback/exchange, temporary-password email via Resend, and write operations on `/api/admin/auth-providers` are disabled by `RequireConnectedMode`.
- `AuthController::changePassword` requires `min:8` and `confirmed` without enforcing mixed-case or numeric complexity (whereas `Admin\UserController::store` and `update` enforce `Password::min(8)->mixedCase()->numbers()`).
- `OidcController::callback` updates `last_login_at` and issues a Sanctum token without writing a `login` event row to `app.user_audit_logs` (unlike local `AuthController::login`).
- `AuthProviderController` exposes configuration rows for `oauth2` and `saml2`, but only `oidc` (and LDAP connection testing) has runtime authentication or test code implemented.

## Access and audit

- Public auth rate limits: `POST /api/auth/login` (`throttle:5,1`), `POST /api/auth/register` (`throttle:3,1`, connected mode only), OIDC redirect/callback/exchange (`throttle:20,1`, connected mode only).
- `GET /api/auth/providers` is public and returns only availability, display label, and redirect path.
- User management (`/api/admin/users*`, including `PUT /api/admin/users/{user}/active`) requires `role:admin|super-admin`; managing or changing the active status of any `super-admin` account requires `super-admin`. Activation and deactivation write `account_activated` and `account_deactivated` rows to `app.user_audit_logs`.
- Auth provider configuration (`/api/admin/auth-providers*`) requires `role:super-admin` and `RequireConnectedMode:read-only` (read-only in synthetic beta).

Related pages: [Roles and permissions](/handbook/roles-and-permissions), [Audit log](/handbook/audit-log), [Data handling and threat model](/handbook/data-handling-and-threat-model).

## Implementation sources

- `backend/app/Http/Controllers/AuthController.php` (`AuthController`)
- `backend/app/Services/AuthService.php` (`AuthService`)
- `backend/app/Http/Controllers/Auth/OidcController.php` (`OidcController`)
- `backend/app/Http/Controllers/Admin/UserController.php` (`UserController`, `setActive`, `authorizeAccountChange`)
- `backend/app/Http/Controllers/Admin/AuthProviderController.php` (`AuthProviderController`)
- `backend/app/Http/Middleware/RequireAssignedAccount.php` (`RequireAssignedAccount`)
- `backend/app/Http/Middleware/RequireConnectedMode.php` (`RequireConnectedMode`)
- `backend/config/sanctum.php` (`expiration`)
- `backend/routes/api.php` (auth and admin user/auth-provider routes)
- `frontend/src/features/administration/pages/AdminDashboardPage.tsx`
- `frontend/src/features/administration/pages/UsersPage.tsx`
- `frontend/src/features/administration/pages/AuthProvidersPage.tsx`
- `frontend/src/features/administration/components/UserDrawer.tsx`
- `frontend/src/features/administration/components/AccountAccess.tsx` (`AccountAccess`)
- `frontend/src/features/administration/components/UserModal.tsx`
- `frontend/src/features/administration/components/ApplicationSettings.tsx`
- `frontend/src/features/settings/pages/SettingsPage.tsx`
- `frontend/src/features/settings/components/AccountSecurityTab.tsx`
- `frontend/src/features/settings/components/AppearanceTab.tsx`
- `frontend/src/features/settings/components/ProfileTab.tsx`
- `frontend/src/features/auth/pages/LoginPage.tsx`
