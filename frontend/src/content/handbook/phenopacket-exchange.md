---
id: phenopacket-exchange
title: Phenopacket exchange
section: Rare disease
order: 520
route: /rare-disease
status: limited
summary: Exports and imports phenotype-level GA4GH Phenopackets v2 JSON documents for diagnostic odysseys using pseudonymous subject identifiers.
---

## Purpose

Phenopacket exchange imports and exports Global Alliance for Genomics and Health (GA4GH) Phenopackets v2 JSON documents [1] for a diagnostic odyssey so structured observed and excluded Human Phenotype Ontology (HPO) terms can move cleanly between Aurora and external rare-disease analysis tools without exposing internal patient identifiers.

Current support is `limited` to phenotype-level interchange (`phenotypicFeatures`); genomic interpretations, diseases, biosamples, and medical actions are not yet exported or imported.

## Using it

1. Open a diagnostic odyssey under `Rare disease`.
2. Click `Export Phenopacket` in the header to download a GA4GH Phenopackets v2 JSON document containing pseudonymous subject identifiers and all recorded HPO features.
3. Click `Import Phenopacket`, choose a `.json` file or paste Phenopacket v2 JSON into `Phenopacket JSON`, and click `Import` to add its phenotypic features into the odyssey.
4. Review the reported imported and skipped counts; terms already recorded on the odyssey are skipped without duplication.

## Data

### Export payload (`GET /api/odysseys/{odyssey}/phenopacket`)

| Top-level field | Value emitted by `PhenopacketExporter::export` |
|---|---|
| `id` | `"aurora-odyssey-<odyssey_id>"` |
| `subject.id` | `"aurora-subject-<odyssey_id>"` (pseudonymous; internal `patient_id`, name, and MRN are never emitted) |
| `phenotypicFeatures[]` | Each feature maps `type: {id, label}`, `excluded` (boolean), optional `onset: {ontologyClass: {id, label: ""}}`, optional `severity: {id, label: ""}`, optional `frequency: {id, label: ""}`, and optional `evidence` (`ECO:0000033` when `evidence` text is present). |
| `metaData` | `created` (ISO-8601), `createdBy: "Aurora"`, `phenopacketSchemaVersion: "2.0"`, and HPO resource metadata (`version = hp/releases/2026-12-09` in synthetic beta or `"latest"` otherwise). |

### Import payload (`POST /api/odysseys/{odyssey}/import-phenopacket`)

Reads `phenotypicFeatures` (must be a JSON array) and returns `{imported: int, skipped: int}`.

## Method

### All-or-nothing validation and idempotent import (`PhenopacketImporter::importInto`)

1. Validates every entry in `phenotypicFeatures` before opening the database write transaction so a single malformed item leaves the odyssey unchanged and returns Hypertext Transfer Protocol (HTTP) status 422 (`InvalidPhenopacketException`):
   - `type.id` is required and must match `^HP:\d{7}$`.
   - `excluded` (default `false`) must be a strict JSON boolean (strings such as `"false"` are rejected so an absent feature cannot invert to present).
   - `type.label`, if non-empty, is truncated to `255` characters (falling back to `hpo_id`).
   - Optional `onset.ontologyClass.id`, `severity.id`, and `frequency.id`, if non-empty, must match `^HP:\d{7}$`.
2. Inside one database transaction, deduplicates incoming rows by `hpo_id` and skips any `hpo_id` already stored on the odyssey.
3. Inserts remaining rows with `evidence = null` and `recorded_by = actor_id`, returning exact `imported` and `skipped` counts.

## Interpretation

Because export uses the pseudonymous identifier `aurora-subject-<odyssey_id>` and omits demographics, names, and medical record numbers, exported Phenopackets do not carry direct personal identifiers. Re-importing an identical Phenopacket into the same odyssey is idempotent (`imported = 0`, `skipped = N`).

## Limits

- **Phenotype-only scope.** `PhenopacketExporter` and `PhenopacketImporter` do not emit or ingest `interpretations` (genomic variants), `diseases`, `biosamples`, `measurements`, `medicalActions`, or `subject.sex`/`dateOfBirth` from the GA4GH Phenopackets v2 specification [1].
- Exported `onset`, `severity`, and `frequency` modifiers emit empty `label: ""` strings because Aurora stores only their HPO identifiers.
- Imported features do not preserve incoming `evidence` entries (`evidence` is always stored as `null`), and re-importing a term that already exists on the odyssey skips it without updating its `excluded` flag or modifiers.

## Access and audit

`GET /api/odysseys/{odyssey}/phenopacket` (`phi.access`) and `POST /api/odysseys/{odyssey}/import-phenopacket` (`phi.write`) require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:odyssey` (`LogPhiAccess`).

Related capabilities: [Diagnostic odyssey](/handbook/diagnostic-odyssey), [Phenotype capture (HPO)](/handbook/phenotype-capture-hpo), [Matchmaker Exchange](/handbook/matchmaker-exchange).

## References

1. Jacobsen JOB, et al. The GA4GH Phenopacket schema defines a computable representation of clinical data. *Nature Biotechnology*. 2022;40(6):817-820. doi:10.1038/s41587-022-01357-4 (PMID: 35705716).

## Implementation sources

- `backend/app/Services/RareDisease/PhenopacketExporter.php` (`export`)
- `backend/app/Services/RareDisease/PhenopacketImporter.php` (`importInto`, `toRow`, `termId`)
- `backend/app/Http/Controllers/DiagnosticOdysseyController.php` (`phenopacket`, `importPhenopacket`)
- `backend/routes/api.php` (Diagnostic odyssey route group)
- `frontend/src/features/rare-disease/components/PhenopacketExportButton.tsx`
- `frontend/src/features/rare-disease/components/PhenopacketImportDialog.tsx`
- `frontend/src/features/rare-disease/types/phenopacketSchema.ts` (`validatePhenopacket`)
