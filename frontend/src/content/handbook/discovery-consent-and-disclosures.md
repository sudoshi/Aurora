---
id: discovery-consent-and-disclosures
title: Discovery consent and disclosures
section: Interoperability
order: 950
status: limited
summary: Append-only opt-in consent ledger and fail-closed disclosure log governing Beacon v2 and Matchmaker Exchange sharing.
---

## Purpose

External genomic discovery networks ([Beacon v2](/handbook/beacon-v2) and [Matchmaker Exchange](/handbook/matchmaker-exchange)) require explicit, revocable patient consent and a complete audit trail of every external peer that received a patient's profile so withdrawals can be followed up. Aurora implements an append-only consent ledger (`DiscoveryConsent`) and a fail-closed disclosure log (`DisclosureLog`) operated through Artisan console commands. The ledger works locally, while the external discovery channels themselves remain disabled in the synthetic beta.

## Using it

1. Administrators can inspect read-only Beacon status and external discovery notes under `Discovery by other institutions` on the `Administration` overview (both channels are off in synthetic beta).
2. To grant opt-in consent for a patient on a specific channel (`beacon` or `mme`), an operator runs `php artisan discovery:consent grant <patient_id> <beacon|mme> --by=<user_email> --document-version=<version> --expires=<YYYY-MM-DD>`.
3. To check a patient's current effective sharing status on a channel, run `php artisan discovery:consent status <patient_id> <beacon|mme>`.
4. To revoke consent immediately, run `php artisan discovery:consent withdraw <patient_id> <beacon|mme> --by=<user_email>`.
5. After a Matchmaker Exchange withdrawal, an active `admin` or `super-admin` runs `php artisan discovery:disclosures <patient_id> --by=<admin_email>` to list every peer that may hold the patient's profile along with peer contact emails, exchange counts, timestamps, outcomes, and odyssey IDs.

## Data

- **`app.discovery_consent_events` (append-only):** `patient_id` (Aurora clinical patient ID, not MRN), `channel` (`beacon` or `mme`), `action` (`grant` or `withdraw`), `document_version` (required on grant, max 100 characters), `expires_at` (required future date on grant), `recorded_by`, `recorded_by_email`, and `recorded_at`.
- **`app.discovery_disclosures` (append-only):** `exchange_id` (UUID correlating multi-step outbound attempts), `channel` (`beacon` or `mme`), `direction` (`outbound` or `inbound`), `event` (`sending`, `delivered`, `refused`, `unconfirmed`, `returned`, `no_match`, `answered_yes`, or `answered_no`), `patient_id` (null for group-level Beacon answers), `odyssey_id`, `peer_id`, and `occurred_at`.

## Method

### Consent state and serialization

Consent is never edited in place; every decision appends a new row to `app.discovery_consent_events`.

- **`DiscoveryConsent::grant`:** requires a valid `patient_id`, an active recording user, a non-empty `document_version` (at most 100 characters), and a strict future `expires_at` date validated against PHP calendar rollover (for example rejecting `2027-02-31`). Inside a database transaction, it acquires a row lock (`lockForUpdate`) on `clinical.patients` so concurrent consent commits serialize in `id` order.
- **`DiscoveryConsent::withdraw`:** acquires the same row lock and appends a `withdraw` row. Withdrawals are always accepted even if no prior `grant` exists on record.
- **Effective status (`grantedPatientIds` and `isGranted`):** evaluates the latest event per patient and channel using PostgreSQL `DISTINCT ON (patient_id) ... ORDER BY patient_id, id DESC`. A patient is considered opted in if and only if the newest event has `action = 'grant'` and `expires_at > now()`. Expired grants automatically cease sharing without needing a manual withdrawal row.

### Fail-closed disclosure logging

Before any Matchmaker Exchange profile leaves Aurora or any Beacon answer is returned, `DisclosureLog` writes to `app.discovery_disclosures`:

- For Matchmaker Exchange outbound queries and inbound matches, `DisclosureLog` acquires a `sharedLock()` on sorted `clinical.patients` IDs to serialize cleanly against concurrent `withdraw` locks, confirms active consent, and writes `sending` (or `returned`) before transmitting. If the log write fails, `DisclosureNotRecordedException` aborts transmission.
- Outbound Matchmaker Exchange attempts then append an outcome event (`delivered`, `refused`, or `unconfirmed`) under the same `exchange_id`.
- For Beacon v2, `DisclosureLog::beaconAnswer` writes `answered_yes` or `answered_no` with `patient_id = null` before returning the response.

## Interpretation

In `php artisan discovery:disclosures`, an outcome of `sending` is displayed as `unknown` because the process wrote the pre-send record before receiving confirmation from the peer. As the command output states, administrators must treat every listed peer as holding the patient's profile regardless of the final recorded outcome, and follow up with each peer's contact address to request deletion upon withdrawal. Beacon answers are group-level events (`patient_id = null`) and do not appear in a single patient's withdrawal report.

## Limits

- Consent management and disclosure reporting are command-line workflows (`discovery:consent` and `discovery:disclosures`); there is no self-service web form in the Aurora user interface for recording discovery consent or viewing disclosure reports.
- `discovery:disclosures` covers only Matchmaker Exchange transfers recorded after the disclosure log table was installed and excludes group-level Beacon answers.
- Withdrawing consent stops future Beacon inclusion and future Matchmaker Exchange sharing immediately, but Aurora cannot automatically delete profiles already transmitted to remote Matchmaker Exchange peers; deletion requires contacting the peers listed by `discovery:disclosures`.
- Both external channels (`beacon` and `mme`) are switched off in the synthetic beta (`beta.synthetic = true`).

## Access and audit

- `php artisan discovery:consent` requires `--by` to match an Aurora user email and records `recorded_by` and `recorded_by_email` on the immutable consent event.
- `php artisan discovery:disclosures` requires `--by` to match an **active** user holding the `admin` or `super-admin` role, and writes a `phi_access` entry (`feature = 'discovery_disclosures'`, `source = 'console'`, `patient_id`) to `app.user_audit_logs` **before** printing the report; if the audit write fails, no report is shown.

Related pages: [Beacon v2](/handbook/beacon-v2), [Matchmaker Exchange](/handbook/matchmaker-exchange), [Audit log](/handbook/audit-log), [Data handling and threat model](/handbook/data-handling-and-threat-model).

## Implementation sources

- `backend/app/Services/Discovery/DiscoveryConsent.php` (`DiscoveryConsent`)
- `backend/app/Services/Discovery/DisclosureLog.php` (`DisclosureLog`)
- `backend/app/Services/Discovery/DiscoveryChannel.php` (`DiscoveryChannel`)
- `backend/app/Services/Discovery/DiscoveryOptInRequiredException.php` (`DiscoveryOptInRequiredException`)
- `backend/app/Services/Discovery/DisclosureNotRecordedException.php` (`DisclosureNotRecordedException`)
- `backend/app/Console/Commands/RecordDiscoveryConsentCommand.php` (`RecordDiscoveryConsentCommand`)
- `backend/app/Console/Commands/ReportDiscoveryDisclosuresCommand.php` (`ReportDiscoveryDisclosuresCommand`)
- `frontend/src/features/administration/components/DiscoverySettings.tsx` (`DiscoverySettings`)
