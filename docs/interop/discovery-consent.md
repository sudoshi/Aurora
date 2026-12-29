# Beacon and Matchmaker Exchange opt-in

A patient is left out of Beacon and Matchmaker Exchange (MME) unless a current opt-in is recorded for that patient and that channel. This describes what the software does. It is not legal or medical advice, and it does not say what consent any law or network requires.

## Rules

- **Default:** no record means not shared.
- **Separate channels:** an opt-in to `beacon` does not cover `mme`, or the reverse.
- **Latest event decides:** a patient is shared only if the latest event for that channel is a grant that has not expired. An older grant never applies again.
- **Expiry is required** for every grant.
- **Append-only:** each decision is a new row in `app.discovery_consent_events`. A database trigger rejects updates and deletes.

## Recording a decision

Run in the backend container. Use the Aurora patient id, not the MRN.

```bash
php artisan discovery:consent grant 123 beacon --by=operator@example.org \
    --document-version=v1 --expires=2027-06-30
php artisan discovery:consent withdraw 123 beacon --by=operator@example.org
php artisan discovery:consent status 123 beacon
```

- `--by` must be the email of an active Aurora user. The command does not check that the person typing is that user, so limit who can run it.
- `--expires` is the first day the opt-in no longer applies, from 00:00 in the application's time zone (UTC by default).
- A withdrawal is accepted even without an earlier grant, so a refusal can be recorded.
- To withdraw from both channels, run the command once for each.

Each event stores the patient, channel, decision, document version, expiry, time, and the recording user's id and email. There is no web page or API for this.

## Where it is enforced

| Path | Without a current opt-in |
|---|---|
| Beacon variant query | The patient is not counted, so the group may fall below the minimum size. |
| Incoming MME match | The patient's cases are not scored or returned. Checked again after scoring. |
| Outgoing MME search | Refused with HTTP 403 and nothing is sent. Checked again before each peer. |

Active peers do not change this. The minimum Beacon group is 5: `BEACON_K_ANONYMITY` can raise it, and a lower, blank or invalid value is treated as 5. Only automated tests can use a smaller group.

## What withdrawal does not do

- It cannot recall data a peer already holds, or stop a request already being sent.
- It does not delete peer results already stored in Aurora for that patient's case.
- It covers Beacon and MME only. Federation snapshots, FHIR exports and other downloads do not use this registry.

## Disclosure and directions

[The append-only disclosure log](disclosure-log.md) records outgoing attempts and their outcome, each returned match and Beacon answers. Review the report after a withdrawal. A patient lock serializes MME disclosure recording with consent changes. A record written before an outgoing attempt does not guarantee receipt. Incoming peers must be active and configured for `inbound` or `both`. Outgoing searches require `outbound` or `both`. An unavailable audit store stops disclosure.

Both services default to disabled. `AURORA_SYNTHETIC_BETA=true` keeps them off regardless of the individual switches. Before any participation, name the operator, approve consent wording and peer agreements, decide how quickly to handle withdrawals and establish disclosure and consent retention. The command's `--by` argument alone does not identify the person at the keyboard.

## Upgrading and rolling back

After the migration, every existing patient is excluded until an opt-in is recorded. Rolling the migration back is refused while the table holds records.

The trigger does not stop a database owner from truncating the table or removing the trigger. Restrict and back up that access separately.
