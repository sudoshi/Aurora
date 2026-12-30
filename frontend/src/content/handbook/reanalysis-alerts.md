---
id: reanalysis-alerts
title: Reanalysis alerts
section: Genomic medicine
order: 340
route: /kb-alerts
status: limited
summary: Monitors canonicalized patient variants and genes for ClinVar and ClinGen Gene-Disease Validity changes, raising deduplicated alerts and review tasks.
---

## Purpose

Reanalysis alerts notify clinicians when external knowledge bases change a previously reviewed variant classification (ClinVar) or gene-disease validity assertion (Clinical Genome Resource (ClinGen) Gene-Disease Validity (GDV) [1]) in a way that could alter diagnosis or management, supporting systematic genomic reevaluation recommended by ACMG [2] and using Global Alliance for Genomics and Health (GA4GH) Variation Representation Specification (VRS) [3] allele identifiers for canonicalization. Each qualifying transition generates a deduplicated alert and an accompanying pending task in `app.patient_tasks` for human review.

## Using it

1. Open `Reanalysis alerts` from the `Evidence` group in the left sidebar (or inspect `Reanalysis alerts` in a patient record's `Genomics` view or a rare-disease odyssey).
2. Filter the worklist by status (`New`, `Acknowledged`, `Dismissed`, `All`) and priority (`Any priority`, `High`, `Medium`).
3. Review each alert's patient link, gene, classification change, source (`ClinVar` or `ClinGen`), priority, status, and raised date.
4. Click `Acknowledge` or `Dismiss` and add an optional note (`Note (optional)`) to record the decision with your account and timestamp.
5. To track a variant for scheduled ClinVar and ClinGen comparisons, expand the variant row in `Genomics` and click `Resolve identifiers` under `Reanalysis tracking`.

## Data

| Table | Key columns | Role |
|---|---|---|
| `clinical.variant_canonical_ids` | `genomic_variant_id`, `caid`, `clinvar_variation_id`, `dbsnp_rs`, `vrs_id`, `assembly`, `baseline_significance`, `baseline_review_status`, `baselined_at` | Stores canonical identifiers (ClinGen Allele Registry CAID, ClinVar VariationID, dbSNP `rs`, GA4GH Variant Representation Specification (VRS) `ga4gh:VA...` ID) and the ClinVar baseline snapshot. |
| `clinical.clingen_gene_validities` | `gene_symbol`, `disease_label`, `disease_id` (Mondo), `moi`, `classification`, `baseline_classification`, `classification_date`, `report_url`, `last_checked_at` | Stores one strongest-validity baseline per `(gene_symbol, disease_label)`. |
| `clinical.kb_change_alerts` | `genomic_variant_id`, `patient_id`, `source` (`clinvar` or `clingen_gdv`), `clinvar_variation_id`, `from_bucket`, `to_bucket`, `from_stars`, `to_stars`, `severity`, `evidence`, `delta_hash` (SHA-256), `status` (`new`, `acknowledged`, `dismissed`), `task_id`, `resolution_note`, `acknowledged_by`, `acknowledged_at` | Stores deduplicated alerts linked to an auto-created `app.patient_tasks` row. |

## Method

### Step 1: Variant canonicalization (`VariantCanonicalizer`)

`POST /api/genomic-variants/{variant}/canonicalize` checks whether `variant.variant` contains `:g.` or `:c.` (HGVS genomic or coding notation). When present, it queries `ClinGenAlleleRegistryService` for `caid`, `clinvar_variation_id`, and `dbsnp_rs`, and queries an optional AnyVar service (`ANYVAR_URL`) via `VrsService::computeId` for a `ga4gh:VA*` identifier (degrading cleanly to `null` when unconfigured). It then matches exact `(genome_build, chromosome, position, ref_allele, alt_allele)` against `ClinVarVariant::current()` to backfill `clinvar_variation_id` and record `baseline_significance` and `baseline_review_status`.

### Step 2: ClinVar bucket, star rating, and transition rules

`ClassificationBucket::normalize` maps ClinVar significance strings in strict order (`conflicting` -> `likely_pathogenic` when containing both `pathogenic` and `likely` without `/` -> `pathogenic` -> `vus` when containing `uncertain` -> `likely_benign` -> `benign` -> `unknown`). `ClassificationBucket::stars` maps review status to `0`..`4` (`practice guideline` = `4`, `expert panel` = `3`, `multiple submitters` without `conflicting` = `2`, `criteria provided` without `no assertion` = `1`, else `0`).

`ReanalysisTransition::severity` filters out noise (such as `pathogenic <-> likely_pathogenic`, `benign <-> likely_benign`, or sub-3-star changes within the same bucket):

```text
Symbols:
  A(b) = true if b in {likely_pathogenic, pathogenic}, false otherwise
  f, t = normalized from_bucket and to_bucket
  sf, st = from_stars and to_stars (0..4)

ClinVar alert severity (evaluated in order):
  high    if A(f) != A(t)                          (enters or leaves actionable P/LP zone)
  medium  if f = vus and t in {benign, likely_benign}
  medium  if f = t and st >= 3 and sf < 3          (expert-panel / guideline upgrade)
  null    otherwise                                (baseline advances silently, no alert)
```

### Step 3: ClinGen Gene-Disease Validity (GDV) transition rules

`GeneValidityReanalysisService::run` downloads current ClinGen GDV curations, deduplicates to the latest curation per `(gene_symbol, disease_label, moi)` and then the highest-ranked classification per `(gene_symbol, disease_label)`, and never alerts on the first observation of a gene-disease pair. `GeneValidityClassification` ranks labels as `Definitive = 6`, `Strong = 5`, `Moderate = 4`, `Limited = 3`, `Disputed = 2`, `Refuted = 1`, other = `0`:

```text
Symbols:
  rf, rt = rank(baseline_classification), rank(current_classification)

GDV alert severity (when baseline and current are both non-empty and differ):
  high    if rt in {1, 2} and rf not in {1, 2}     (moved into Disputed or Refuted)
  high    if rt >= 5 and rf <= 3                   (upgraded from <= Limited to Strong/Definitive)
  medium  for any other change between classifications
  null    if baseline is empty, current is empty, or normalized strings match
```

For every qualifying ClinVar or GDV transition, Aurora computes a SHA-256 `delta_hash` to skip duplicates, creates a `pending` task in `app.patient_tasks` (`priority = high` for `high` alerts, `normal` for `medium`), creates the `kb_change_alerts` row (`status = new`), and advances the stored baseline inside one transaction.

### Worked example

Running `ClassificationBucket`, `ReanalysisTransition::severity`, and `GeneValidityClassification::severity` on representative transitions:

```text
ClinVar transitions:
  "Uncertain significance" (1*) -> "Likely pathogenic" (3*)  => severity = high
  "Uncertain significance" (1*) -> "Benign" (2*)             => severity = medium
  "Pathogenic" (1*)             -> "Likely pathogenic" (1*)  => severity = null (suppressed)
  "Pathogenic" (2*)             -> "Pathogenic" (3*)         => severity = medium

ClinGen GDV transitions:
  Limited (rank 3)    -> Definitive (rank 6)  => severity = high
  Moderate (rank 4)   -> Disputed (rank 2)    => severity = high
  Strong (rank 5)     -> Definitive (rank 6)  => severity = medium
  Definitive (rank 6) -> Definitive (rank 6)  => severity = null
```

## Interpretation

Reanalysis alerts are triage notifications, not automated variant reclassifications. Acknowledging or dismissing an alert updates `kb_change_alerts.status` only; clinicians must separately review and close the auto-created `app.patient_tasks` item and update any [Variant classification](/handbook/variant-classification) record.

## Limits

- **Resolving identifiers stores an empty row when nothing matches.** `VariantCanonicalizer::canonicalize` always persists a `clinical.variant_canonical_ids` row via `updateOrCreate` with `baselined_at` and `canonicalized_at` even when `caid`, `clinvar_variation_id`, `dbsnp_rs`, `vrs_id`, and `baseline_significance` are all `null`, so unresolved variants cannot trigger ClinVar alerts until re-resolved with a matching genome build and coordinates or a full HGVS expression.
- On the hosted beta, ClinVar refreshes every Tuesday and tracked variants are compared at 09:00 UTC. ClinGen Allele Registry resolution, AnyVar VRS computation (`ANYVAR_URL`), and live ClinGen GDV downloads are unavailable or unconfigured in isolated synthetic beta deployments; the worklist operates on any pre-seeded or locally triggered alerts.
- `ReanalysisService::evaluate` and `GeneValidityReanalysisService::evaluateCuration` attribute auto-generated review tasks to `User::query()->value('id')` (the first user row in `app.users`) rather than a dedicated system user or the patient's care team.
- `GeneValidityReanalysisService::evaluateCuration` collapses multiple modes of inheritance for the same `(gene_symbol, disease_label)` into the single strongest classification, so a downgrade on one inheritance mode can be masked if another mode remains higher ranked.
- `VariantReanalysisController::acknowledge` accepts `acknowledged` or `dismissed` and does not prevent re-acknowledging an already resolved alert.

## Access and audit

All reanalysis endpoints require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:genomics` (`LogPhiAccess`), with open clinical workspace access:

| Method | Endpoint | Audit action |
|---|---|---|
| `POST` | `/api/genomic-variants/{variant}/canonicalize` | `phi.write` |
| `GET` | `/api/patients/{patient}/kb-alerts` | `phi.access` |
| `GET` | `/api/kb-alerts` | `phi.access` |
| `POST` | `/api/kb-alerts/{alert}/acknowledge` | `phi.write` |

Related capabilities: [ClinVar reference](/handbook/clinvar-reference), [Variant classification](/handbook/variant-classification), [Flags and tasks](/handbook/flags-and-tasks).

## References

1. Strande NT, et al. Evaluating the clinical validity of gene-disease associations: an evidence-based framework developed by the Clinical Genome Resource. *American Journal of Human Genetics*. 2017;100(6):895-906. doi:10.1016/j.ajhg.2017.04.015 (PMID: 28552198).
2. Deignan JL, Chung WK, Kearney HM, Monaghan KG, Rehder CW, Chao EC. Points to consider in the reevaluation and reanalysis of genomic test results: a statement of the American College of Medical Genetics and Genomics (ACMG). *Genetics in Medicine*. 2019;21(6):1267-1270. doi:10.1038/s41436-019-0478-1 (PMID: 31015575).
3. Wagner AH, et al. The GA4GH Variation Representation Specification: a computational framework for variation representation and federated identification. *Cell Genomics*. 2021. doi:10.1016/j.xgen.2021.100027 (PMID: 35311178).

## Implementation sources

- `backend/app/Services/Genomics/Reanalysis/ReanalysisService.php` (`run`, `evaluate`)
- `backend/app/Services/Genomics/Reanalysis/ClassificationBucket.php` (`normalize`, `rank`, `isActionable`, `stars`)
- `backend/app/Services/Genomics/Reanalysis/ReanalysisTransition.php` (`severity`)
- `backend/app/Services/Genomics/Reanalysis/GeneValidityReanalysisService.php` (`run`, `currentByGene`, `evaluateCuration`)
- `backend/app/Services/Genomics/Reanalysis/GeneValidityClassification.php` (`rank`, `severity`)
- `backend/app/Services/Genomics/Reanalysis/VariantCanonicalizer.php` (`canonicalize`, `hgvsFor`, `matchClinVar`)
- `backend/app/Services/Genomics/Reanalysis/VrsService.php` (`computeId`)
- `backend/app/Http/Controllers/VariantReanalysisController.php` (`canonicalize`, `patientAlerts`, `worklist`, `acknowledge`)
- `backend/app/Http/Requests/AcknowledgeKbAlertRequest.php` (`rules`)
- `backend/routes/api.php` (Variant reanalysis route group)
- `frontend/src/features/reanalysis/pages/KbAlertWorklistPage.tsx` (`KbAlertWorklistPage`)
- `frontend/src/features/reanalysis/components/ReanalysisAlertsPanel.tsx`
- `frontend/src/features/reanalysis/components/ResolveAlertDialog.tsx`
- `frontend/src/features/reanalysis/components/AlertChange.tsx`
- `frontend/src/features/genomics/components/CanonicalIdentifiers.tsx` (`CanonicalIdentifiers`)
