# Rare-disease interoperability: beta decisions and operating controls

GA workstream W9 covers identity, evidence refresh and exchange. See the [offline HPO catalog](hpo.md) and [optional Phen2Gene experiment](phen2gene.md). This describes what the software does and what an operator must decide. It is not legal advice, and it does not say what consent any law or network requires.

## Summary

| Topic | Beta position |
|---|---|
| Variant identity | ClinGen Allele Registry ID (CAID) where available. Computed VRS IDs are deferred. |
| ClinGen gene validity | Refreshed before each comparison. A failed refresh raises no alerts and fails visibly. |
| ClinVar evaluation date | Not stored and not shown. |
| Beacon | Off by default. Requires site activation and current opt-in. Suppresses small groups. |
| Matchmaker Exchange (MME) | Off by default. Requires site activation, an eligible peer and current opt-in. |

## Variant identity (W9-T01)

**Decision:** the beta uses CAIDs only. `ANYVAR_URL` stays blank, so `vrs_id` stays empty.

Computing VRS IDs needs AnyVar, SeqRepo and UTA running and maintained. No beta feature needs them. An optional setup exists in `docker/vrs/`; it looks up sequences through a public service, so review that before using it with patient data.

- A CAID is looked up only when the stored variant text contains `:g.` or `:c.` HGVS. Other variants have no CAID, and matching to ClinVar uses build, position and alleles.
- The lookup sends the variant description to ClinGen, without patient details. It is not made when `CLINGEN_AR_BASE` is blank or in the synthetic beta.
- An empty CAID or VRS ID means "not assigned", never "not a known variant".

**Revisit when** a partner requires VRS IDs, or variants must be compared across sites without a shared registry.

## ClinGen gene-disease validity (W9-T02)

`genomics:reanalyze-gene-validity` downloads the current ClinGen file, then compares it with the last classification seen for each patient gene. A change creates one alert and one review task per affected patient.

| Situation | Result | Exit code |
|---|---|---|
| Download succeeds | Classifications updated, alerts raised for changes | 0 |
| Server error, no connection, or unexpected file | Nothing changed, error logged | 1 |
| `CLINGEN_GDV_CSV_URL` is blank | Skipped with a warning, no request | 0 |
| Synthetic beta (`AURORA_SYNTHETIC_BETA`) | Skipped with a warning, no request | 0 |

An interrupted run can be repeated safely: alerts already raised are not repeated.

It is scheduled for 03:00 on the 9th of each month, outside the synthetic beta. That needs a running Laravel scheduler. **Admin > System Health > ClinGen Sync** shows the last successful check.

Limits:

- The first time a gene and disease are seen, the classification is recorded without an alert.
- If ClinGen lists the same gene and disease under several inheritance modes, the strongest classification represents them. A change to a weaker one raises no alert. Tracking each mode needs a database change.
- If ClinGen removes a curation, no alert is raised.

## ClinVar evaluation dates (W9-T03)

**Decision:** Aurora does not store ClinVar's last-evaluated date in the beta. The VCF file it loads does not include that date.

- Never show `last_synced_at` as the date a variant was evaluated. It is the date Aurora downloaded the file.
- ClinVar alerts depend on changes in classification and review status, not on this date.
- ClinGen's own `classification_date` is stored, and applies to the gene and disease only, not to a variant.

**Revisit when** a report or rule must show how recent a ClinVar classification is. ClinVar's `variant_summary.txt` includes a last-evaluated date. Loading it would need:

1. a nullable date column, with missing dates kept empty;
2. matching on VariationID and genome build together;
3. tests for missing dates and for variants listed under both builds.

## Beacon controls

When enabled outside the synthetic workspace, Beacon requires no sign-in. It answers whether a variant is present, and never returns records.

| Control | Behaviour |
|---|---|
| Granularity | `boolean` by default, or `count`. Any other request is answered as `boolean`. |
| Minimum group (k) | `BEACON_K_ANONYMITY`, default 5. Fewer distinct patients than k is answered "no", with a count of 0. |
| Counts | Rounded down to a multiple of k. |
| Filters | Female (`NCIT:C16576`), male (`NCIT:C20197`), SNV (`SO:0001483`). Any other filter returns an error. |
| Genome build | A variant of unknown build never matches a request that names a build. |
| Rate limit | 60 variant queries a minute. |

- Because small groups are hidden, "no" means "not disclosed". It does not mean the variant is absent.
- A blank, invalid or smaller value resolves to at least 5 outside automated tests. Only patients with an active Beacon grant count.
- These limits lower the risk of identifying someone. They do not remove it, especially for repeated queries as data changes.

## Matchmaker Exchange controls

The local search may disclose a case identifier, site contact, phenotype terms and gene-level findings to active outbound peers. Coordinates require a known build. An active inbound peer needs an appropriate direction, a valid token and an eligible match. The patient must have a current MME grant. A rare combination of findings may identify someone even without a name or medical record number.

## Opt-in, withdrawal and records

`BEACON_ENABLED` and `MME_ENABLED` default to false. The synthetic workspace refuses exchange regardless of these settings. The two services require [separate grants](discovery-consent.md). A missing, withdrawn or expired grant excludes the patient. A new withdrawal does not erase an earlier disclosure or recall a delivered profile.

The [disclosure log](disclosure-log.md) records attempts and outcomes for MME and coarse answers for Beacon. A failed audit write stops disclosure. The operator must review the history of affected peers when processing a withdrawal. Do not delete a referenced peer. Deactivate it and follow the agreed notification process.

## Conditions for future participation

Identify a data steward, define who can authorize releases, agree peer direction and contact details, document consent wording and retention, and rehearse withdrawal with synthetic records. Approve a data-sharing agreement and transport boundary per site. Do not assume a discovery grant authorizes FHIR export, a federation snapshot or another channel. See the [connected release checklist](../deployment/ga-operator-checklist.md).
