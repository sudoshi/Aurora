# Clinical data adapters

Set `CLINICAL_DATA_ADAPTER` in the Laravel environment and rebuild the config cache on the intended application. Restart long-running workers after changing configuration. Select one driver per deployment. `PatientService` rejects an unknown driver when instantiated.

| Driver | Intended use |
|---|---|
| `manual` | Default. Reads local Aurora records and returns the application model used in the beta. |
| `fhir` | Adds FHIR R4 projections to local patient records. Preserves the core application fields. |
| `omop` | Adds OMOP-shaped records with patient identity mapped to `person_id`. The projection leaves the OMOP vocabulary schema read-only. |

All three use local clinical data. Selecting a driver creates no connection to a remote EHR or write-back route. Keep identified bundles inside the authorized boundary. The Beacon/MME opt-in registry does not authorize downloads or FHIR export.

## Check a change

1. Run `scripts/test-backend.sh` with disposable PostgreSQL. `backend/tests/Feature/Interop/ClinicalAdapterContractTest.php` covers the three projections and the inputs expected by Abby and decision drafting.
2. Use the [CI workflow](../../.github/workflows/ci.yml) FHIR step for Java 17, the pinned HL7 validator JAR and the matching checksum. Run `bash tests/fhir/validate.sh` from `backend` with `FHIR_VALIDATOR_JAR` and a dedicated migrated test database. No runtime endpoint is called by the validator.
3. Record the validator version, file count, errors and remaining warnings. The R4 run covers the exported resources and the Aurora component CodeSystem. Offline validation checks structure and known systems. HCPCS, ATC and ICD-10-PCS remain explicitly unverified. Terminology membership requires a separate configured terminology service.
4. Verify service contracts against the real migrated schema with `scripts/beta.sh contracts`. Cohort analysis currently queries local records directly. It has its own [contract](genomic-analysis.md). There is no standards-backed cohort adapter to certify.

See [IPS planning](ips-export.md) for the next outbound bundle. Do not infer an allergy status from an absent source.
