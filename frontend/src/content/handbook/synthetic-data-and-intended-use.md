---
id: synthetic-data-and-intended-use
title: Synthetic data and intended use
section: Orientation
order: 20
status: available
summary: Defines Aurora's synthetic beta operating mode, what seeded synthetic cohorts exist, which external services are disabled, and intended-use boundaries.
---

## Purpose

Aurora's preview deployment runs in a synthetic beta mode controlled by `config('beta.synthetic')` (environment variable `AURORA_SYNTHETIC_BETA`). All seeded patient charts, clinical notes, laboratory histories, imaging measurements, genomic findings, multidisciplinary cases, and simulated reanalysis alerts in this deployment are fictional records constructed for workflow evaluation and research review; no real patient data is included.

Aurora is not clinically validated and is not a medical device. Outputs from deterministic calculators (such as variant point scoring and baseline target-lesion comparison) and model-assisted tools are research-use aids that require independent clinician review.

## Data

All records across the seeded cohorts are fictional. `DatabaseSeeder` populates 32 base patients, which `SyntheticCohortSeeder` expands to 43 fictional patients on a dedicated `*_e2e`, `*_beta`, or `*_test` PostgreSQL database (adding `SYN-TAVR-001` via `CardiacDemoSeeder` if absent, adding 10 new `CX-*` patients, and enriching all 33 existing patients):

| Seeder | Patients | Scope |
|---|---|---|
| `ClinicalDemoSeeder` | 12 | Fictional multidisciplinary cases prefixed `DEMO-`: three rare disease (*TTR* hereditary transthyretin amyloidosis, tuberous sclerosis complex, cryopyrin-associated periodic syndrome), three pre-surgical (coronary artery bypass grafting, hyperthermic intraperitoneal chemotherapy, von Hippel-Lindau and hereditary hemorrhagic telangiectasia), three oncology (lung *EGFR*, colorectal *BRAF*, triple-negative breast *BRCA1*), and three undiagnosed (Erdheim-Chester disease, VEXAS syndrome, autoimmune polyendocrine syndrome type 1). |
| `GoldenCohortSeeder` | 20 | Four fictional oncology benchmark cohorts (`breast.json`, `nsclc.json`, `pdac.json`, `rcc.json`; 5 patients each, prefixed `GC-`, `source_type = 'golden_cohort'`) containing demographics, conditions, medications, drug eras, genomic variants, imaging studies, measurements, visits, and outcome trajectories. |
| `CardiacDemoSeeder` | 1 | Opt-in fictional Cardiac Heart Team / TAVR case (`SYN-TAVR-001`) installing `CardiacHeartTeamPack`, imaging studies, tasks, and a session case awaiting review (also invoked automatically by `SyntheticCohortSeeder` if absent). |
| `SyntheticCohortSeeder` | +10 new, 33 enriched (43 total) | Additive upgrade on the 32-patient base roster plus `SYN-TAVR-001`: adds 10 fictional patients (`CX-MED-001`..`004`, `CX-SUR-001`..`003`, `CX-RD-001`..`003`), enriches all 33 existing patients so all 43 charts carry longitudinal records and cases, seeds diagnostic odysseys, constitutional variant classifications, canonical identifiers, and simulated local reanalysis alerts, and invokes `AcmgGeneSpecificationSeeder`. |

### Full seeded synthetic cohort totals (43 fictional charts)

Counted directly from `ClinicalDemoSeeder`, `GoldenCohortSeeder`, `CardiacDemoSeeder`, and `SyntheticCohortSeeder` fixtures:

| Record type | Seeded total | Breakdown / notes |
|---|---|---|
| Fictional patients | `43` | `12` `DEMO-*`, `20` `GC-*`, `1` `SYN-TAVR-001`, `10` `CX-*`; `6` charts carry a recorded `deceased_at` date (`GC-BRCA-05`, `GC-NSCLC-05`, `GC-PDAC-03`, `GC-PDAC-05`, `GC-RCC-04`, `DEMO-ON-002`). |
| Visits | `710` | `232` demo, `89` golden cohort, `389` longitudinal synthetic cohort. |
| Clinical notes | `810` | `122` demo, `688` longitudinal synthetic cohort. |
| Laboratory and vital measurements | `4,909` | `443` demo (`33` direct, `410` panels), `200` golden cohort, `4,266` longitudinal synthetic cohort. |
| Medication records | `325` | `99` demo, `66` golden cohort, `160` longitudinal synthetic cohort. |
| Imaging studies | `258` | `104` demo, `2` cardiac demo, `65` golden cohort, `87` longitudinal synthetic cohort. |
| Genomic variants | `240` | `27` demo, `210` golden cohort, `3` longitudinal synthetic cohort. |
| Multidisciplinary cases | `43` | One case per fictional chart (`reviews.json`). |
| Diagnostic odysseys | `10` | `49` HPO phenotype features and `60` status transitions (`journeys.json`). |
| Constitutional ACMG worksheets | `12` | `11` confirmed and `1` pending (*CFH* on `DEMO-RD-003`), with `17` applied criteria entries, `12` canonical identifiers, and `6` simulated local reanalysis alerts (`variant-reviews.json`). |

Bulk imaging records imported from The Cancer Imaging Archive (TCIA) with `source_type = 'tcia'` are excluded from the curated roster by `ClinicalPatient::scopeRosterVisible` but remain accessible by identifier in imaging views.

When the operator connects the optional imaging viewer on a synthetic site (`IMAGING_VIEWER_ENABLED = true`, set via `BETA_IMAGING_ENABLED=true` in the beta deployment), `ExampleScans` (`backend/resources/imaging/example-scans.json`) pairs 12 of the 258 synthetic studies with 12 public, de-identified TCIA scans (`CMB-BRCA`, `CMB-LCA`, `CMB-CRC`, `TCGA-BRCA`, `TCGA-KIRC`, `Vestibular-Schwannoma-SEG`, and `CPTAC-LUAD`; licensed under CC BY 3.0 or CC BY 4.0). Each example scan belongs to a different person than the synthetic patient and carries an `Example scan from a different person.` notice stating what it depicts, its TCIA source, and its license; reports and recorded measurements remain synthetic, measurements drawn on an example scan are not saved, pancreas records have no example scan, and all other studies continue to show no stored images.

## Method

When `beta.synthetic = true`, middleware and controller guards enforce an isolated operating mode across authentication, external discovery, and generative drafting:

| Capability | Behavior when `beta.synthetic = true` | Enforcing code |
|---|---|---|
| Account access and initial password | Inactive accounts receive Hypertext Transfer Protocol (HTTP) status 401; accounts with `must_change_password = true` receive HTTP 403 on all application programming interface (API) endpoints except `/api/auth/user`, `/api/auth/change-password`, and `/api/auth/logout`. | `RequireAssignedAccount` |
| Self-registration and OpenID Connect (OIDC) sign-in | Blocked with HTTP 403; only operator-assigned local accounts are permitted. | `RequireConnectedMode` |
| External sign-in and artificial intelligence (AI) provider changes | Safe read methods (`GET`, `HEAD`) remain available (`read-only` mode); mutations (`PUT`, `POST`, `DELETE`) return HTTP 403. | `RequireConnectedMode` (`read-only`) |
| External discovery (Beacon v2 and Matchmaker Exchange) | All Beacon and Matchmaker Exchange (MME) endpoints return HTTP 404 (`"Discovery is not enabled."`). | `RequireDiscoveryEnabled` |
| Model-generated genomic briefings and decision drafts | `POST /api/ai/decision-support/genomic-briefing` and `POST /api/ai/abby/draft-decision` return HTTP 403 unless the operator has connected a model. The hosted beta uses Google Gemini, so questions and synthetic records are sent to Google. | `AiServiceClient::modelConnected` |
| ClinVar reference refresh | `POST /api/genomics/clinvar/sync` returns HTTP 403 unless `beta.clinvar_connected = true` (`AURORA_CLINVAR_CONNECTED` / `BETA_CLINVAR_ENABLED`). The hosted beta is connected and refreshes GRCh38 from NCBI weekly on Tuesdays at 06:00 UTC. | `ClinVarSyncService::available` |
| Imaging archive import and viewer | Orthanc DICOMweb indexing, series indexing, and server folder imports are turned off. The viewer is off unless the operator connects it (`IMAGING_VIEWER_ENABLED=true`, set via `BETA_IMAGING_ENABLED=true` in the beta deployment); when connected on a synthetic site, only the 12 listed public TCIA example scans can open read-only without saving drawn measurements. | `ExampleScans`, `ImagingViewerController::authorizeStudy` |
| Human Phenotype Ontology (HPO) search | Uses a bundled offline subset rather than external ontology APIs. | `HpoService`, `HpoExampleTerms` |

## Interpretation

Every handbook page marks its current synthetic beta state with one of three terms:

- `available`: operates within the synthetic beta without an external dependency switch-off.
- `limited`: operates with documented functional, algorithmic, or interface restrictions.
- `disconnected`: implemented in the repository, but its required external service or network integration is disabled in the synthetic beta.

Do not enter real protected health information (PHI) into a synthetic beta environment.

## Limits

- Synthetic cohorts are constructed to exercise application workflows and do not represent clinical prevalence, real-world missingness, or validated outcome distributions.
- No clinical accuracy, sensitivity, specificity, or diagnostic performance study has been conducted on Aurora's calculators or AI pipelines.
- Disabling `beta.synthetic` lifts the isolation guards above, so production clinical deployment requires independent institutional security review, credential provisioning, and validation.

## Access and audit

Environment configuration (`backend/config/beta.php`) is read at runtime by Laravel middleware and controllers and cannot be toggled through the user interface. Operator-assigned accounts and password changes are recorded in `app.user_audit_logs`.

Related capabilities: [Overview](/handbook/overview), [Accounts and sign-in](/handbook/accounts-and-sign-in), [Data handling and threat model](/handbook/data-handling-and-threat-model).

## Implementation sources

- `backend/config/beta.php`
- `backend/app/Http/Middleware/RequireAssignedAccount.php` (`handle`)
- `backend/app/Http/Middleware/RequireConnectedMode.php` (`handle`)
- `backend/app/Http/Middleware/RequireDiscoveryEnabled.php` (`handle`)
- `backend/app/Http/Controllers/AiProxyController.php` (`proxy`)
- `backend/app/Services/AiServiceClient.php` (`modelConnected`)
- `backend/app/Services/Genomics/ClinVarSyncService.php` (`available`)
- `backend/app/Services/Imaging/ExampleScans.php` (`enabled`, `forStudy`, `contains`)
- `backend/resources/imaging/example-scans.json`
- `backend/app/Http/Controllers/ImagingViewerController.php` (`authorizeStudy`)
- `backend/database/seeders/ClinicalDemoSeeder.php` (`PATIENT_SEEDERS`, `run`)
- `backend/database/seeders/GoldenCohortSeeder.php` (`run`, `seedPatient`)
- `backend/database/seeders/CardiacDemoSeeder.php` (`MRN`, `run`)
- `backend/database/seeders/SyntheticCohortSeeder.php` (`ANCHOR`, `SOURCE`, `run`)
- `backend/database/seeders/SyntheticCohort/Charts.php` (`TABLES`, `patient`, `import`)
- `backend/database/seeders/SyntheticCohort/DiagnosticHistory.php` (`record`)
- `backend/database/seeders/SyntheticCohort/VariantReviews.php` (`record`, `worksheet`, `alert`)
- `backend/database/seeders/SyntheticCohort/FixtureRepairs.php` (`prepare`)
- `backend/database/data/synthetic-cohort/reviews.json`
- `backend/database/data/synthetic-cohort/journeys.json`
- `backend/database/data/synthetic-cohort/variant-reviews.json`
- `backend/app/Models/Clinical/ClinicalPatient.php` (`scopeRosterVisible`)
