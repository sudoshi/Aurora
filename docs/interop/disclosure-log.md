# Disclosure log for Matchmaker Exchange and Beacon

GA plan item W9. Aurora records each disclosure through Matchmaker Exchange (MME) and each Beacon variant answer **before** it happens. If the record cannot be written, nothing is shared. The main use is a withdrawal: finding which peers may already hold a patient's profile.

This describes what the software does. It is not legal advice, and it does not say what must be logged, reported or kept. For the opt-in rules, see [discovery-consent.md](discovery-consent.md).

## What is recorded

Entries are in `app.discovery_disclosures`. Each has a time, channel, direction, event and an exchange id that ties related entries together.

| Path | Events | References |
|---|---|---|
| Outgoing MME search | `sending`, then `delivered`, `refused` or `unconfirmed` | Peer, patient, odyssey |
| Incoming MME request with matches | `returned`, one for each case | Peer, patient, odyssey |
| Incoming MME request without matches | `no_match` | Peer |
| Beacon variant query | `answered_yes` or `answered_no` | None |

- `delivered`: the peer accepted the request. `refused`: the peer answered with an error or a redirect. `unconfirmed`: no answer arrived.
- **A refused or unconfirmed request may still have been received.** So may one with only a `sending` entry.
- `answered_no` includes groups below the Beacon minimum size, so the log does not reveal that such a group exists.
- Repeating a search sends the profile again, so it is recorded again.

**Never recorded:** phenotypes, genes, variants, names, contact details, tokens, the peer's question, the Beacon question, or the caller's IP address.

## Handling a withdrawal

Run in the backend container. Use the Aurora patient id, not the MRN.

1. Record the withdrawal for each channel that applies:

   ```bash
   php artisan discovery:consent withdraw 123 mme --by=operator@example.org
   ```

2. List the peers:

   ```bash
   php artisan discovery:disclosures 123 --by=admin@example.org
   ```

3. Contact every peer listed, whatever the outcome shown. Aurora does not contact peers or recall data.

The report shows each peer's name and contact as they are now in `app.mme_peers`, with the number of exchanges, first and last times, last outcome and odyssey ids. The odyssey id lets a peer find the case, because Aurora sends it as `aurora-odyssey-<id>`.

A request that was already recorded when the withdrawal was saved may still be sent just after it. It is in the log, so **run the report again a few minutes later.**

## Access

- `--by` must be the email of an active administrator, and each report is written to the user audit log before it is shown.
- The command does not check that the person typing is that administrator, so limit who can open a shell in the container.
- There is no web page or API for this log.

## Guarantees and limits

- **Append-only.** A database trigger rejects updates and deletes. It does not stop a database owner from truncating the table or removing the trigger.
- **No duplicates.** The database allows one start and one outcome for each outgoing request, and one entry for each case in an answer.
- **Withdrawals are ordered.** Recording an MME disclosure and recording a withdrawal lock the same patient, so one is always clearly first.
- **It may overstate.** An entry means Aurora was about to share. A crash or lost connection may have stopped it.
- **Peers and patients in the log cannot be deleted.** Deactivate a peer instead. Do not reuse its row for another organization, or old entries will name the wrong one.
- **Not covered:** exchanges from before this log was installed, FHIR exports, federation snapshots and other downloads.
- **If the log fails,** outgoing searches, incoming MME requests and Beacon variant queries return HTTP 503.

## Operator decisions

- How long to keep entries. Nothing removes them, and the trigger blocks routine deletion.
- Beacon is public and each variant query adds an entry, so watch the table's size. The rate limit is 60 requests a minute for each caller.
- Who contacts peers after a withdrawal, and how quickly.

## Upgrading and rolling back

Run migration `2026_12_29_210000` before deploying this code; without the table, these features return 503. Rolling back is refused while the table holds entries.
