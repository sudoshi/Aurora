# Descriptive genomic analysis

These endpoints summarize the local clinical tables for authenticated research users. They require the same access and audit controls as other genomic views. The synthetic beta uses generated patients. These summaries do not estimate treatment benefit, establish a negative test or prescribe management.

| GET route under `/api/genomics` | Unit and interpretation |
|---|---|
| `analysis/survival` | One interval per person with variant records and usable visits. A matching record uses a case-insensitive gene and optional exact variant text. The comparison group has no matching record. The legacy `wildtype` response key is a transport name only. |
| `analysis/treatment-matrix` | A distinct person with a recorded gene and medication. Repeated prescriptions do not create extra people. Drug labels come from the records. Exposure and a variant can occur at different times. |
| `analysis/characterization` | Counts unique people for each reported gene and records for variant types. No callable-base denominator is available, so the mutation-burden distribution stays empty. |
| `tumor-board/{patient}` | At most the latest 200 variant records by ID, with an explicit truncation flag. Comparisons involve other people with a record for the same gene. Actionability labels come from previously recorded tiers. |

Follow-up starts at the first recorded eligible visit. A documented death is an event. Otherwise, follow-up ends at the latest eligible recorded visit or discharge. Unusable intervals are excluded. Ties apply events before censoring. The chart refuses cohorts above 20,000 people. A median that is never reached remains empty and the page labels it accordingly.

These are unadjusted descriptions. Missing records, referral patterns and variable follow-up affect comparisons. Verify contracts in `backend/tests/Feature/Api/GenomicAnalysisTest.php` and browser behavior in `e2e/tests/clinical-workflows.spec.ts`.
