# Comparing structured research records

In a generated patient profile, choose **Similar Patients** and **Encode**. Encode at least one other generated profile, then return to the first. A site with no comparable profiles will show an empty or setup state. Re-encode both profiles after changing the reference data. Login roles and fingerprint permissions are separate from the patient's case team.

| Permission | Allows |
|---|---|
| `fingerprint.view` | Read the profile status, available dimensions, weights and saved summaries |
| `fingerprint.encode` | Create or update a profile representation |
| `fingerprint.search` | Run a comparison and adjust the current query's weights |
| `fingerprint.assess` | Record an assessment |

New synthetic roles receive defaults from [FingerprintPermissionSeeder](../../backend/database/seeders/FingerprintPermissionSeeder.php). A super-admin can administer the setup. Existing roles keep their provisioned grants across ordinary setup. Review them before an upgrade. The observer role has no fingerprint access by default.

## Reading the result

The example site selects `structured-v3`. Each of clinical, genomic and imaging records has its own availability flag, date, input richness value and 256-component vector. Structured mode uses bounded counts and categories and leaves the semantic portion empty. The server compares the available dimensions using pgvector cosine similarity and the selected positive weights. The reference profile is excluded. A missing dimension supplies no positive contribution. Only compatible encoder versions participate. A profile with no shared, positively weighted dimension does not qualify.

Two patients can have similar record counts for unrelated reasons. A high result cannot establish clinical similarity, an outcome, diagnosis or treatment effect. Input richness is a heuristic. The beta does not send the vectors to other institutions. A separate [two-site exercise](../federation/compose-smoke.md) checks aggregate exchange with explicit source selection and generated vectors.

The optional text encoders carry model-specific version labels. A provider outage, invalid vector, incompatible model or missing input is actionable as a setup error. Do not mix old vectors with current ones or fill missing values with a stand-in embedding. The separate 768-component search index uses its own model version and must be rebuilt for the chosen provider.

## Outcome records

The current computation version is `confirmed-assessments-v2`. The tumor-response component reads only attributable, confirmed, non-computed RECIST assessments with a supported recorded category. A diameter in millimetres cannot supply that category. Missing components stay unavailable. The service rejects a wholly empty or invalid response before replacing saved values. Old calculations require recomputation from the correct source records.

Current descriptive scores are research prototypes. The treatment, laboratory and visit summaries do not adjust for treatment selection, exposure time or a validated endpoint. No performance or clinical suitability claim is made. See [measurement boundaries](response-comparisons.md), [service access](service-access.md) and the [data inventory](../security/data-handling.md).

Run `FingerprintWorkflowTest`, `OutcomeWorkflowTest`, the Python encoder and outcome tests, and `e2e/tests/fingerprint.spec.ts` against private fixtures.
