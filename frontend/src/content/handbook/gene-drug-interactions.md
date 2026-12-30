---
id: gene-drug-interactions
title: Gene-drug interactions
section: Genomic medicine
order: 350
route: /genomics
status: available
summary: Queries curated gene-drug sensitivity and resistance evidence from the local database and optionally synchronizes OncoKB treatment annotations when configured.
---

## Purpose

Gene-drug interactions catalog published therapeutic sensitivity and resistance associations between mutated genes and targeted or pharmacogenomic drugs (covering both oncology biomarkers such as *BRAF*, *EGFR*, *KRAS*, and *BRCA1*, modeled on the OncoKB precision oncology knowledge base [1], and non-oncology genes such as *TTR*, *TSC2*, and *VHL*). The table powers both standalone genomics queries and patient-level [Radiogenomics](/handbook/radiogenomics) matching.

## Using it

1. Open `Genomics` from the `Evidence` group in the left sidebar and select the `Drug associations` tab.
2. Switch between `Evidence library` (curated database records) and `Used in patient recommendations` (the fixed reference list used alongside patient records).
3. Filter by gene or drug name and by effect (`Any effect` or a specific relationship) to inspect drug class, evidence level, and clinical basis.
4. Inspect gene-matched drugs directly inside any expanded variant row (`Drugs associated with <gene>`) or inside a patient record's `Genomics` view (`Drugs to discuss` and `Treatment history`).
5. Confirm exact variant specificity (for example, *KRAS* G12C versus general *KRAS* mutations) against primary prescribing guidelines before acting on any entry.

## Data

### Database table (`clinical.gene_drug_interactions`)

`GeneDrugInteractionSeeder` seeds 42 curated interactions across oncology and rare-disease genes. `GET /api/genomics/interactions` supports filtering by exact `gene` (uppercased), `evidence_level`, `relationship`, `source`, and `limit` (default `100`, capped at `200`), ordered by `gene ASC, evidence_level ASC`:

| Field | Meaning |
|---|---|
| `gene`, `variant_pattern` | Uppercase gene symbol and optional variant match pattern (for example, `G12C` or `*`). |
| `drug`, `drug_class` | Therapy name (or `+`-joined combination for OncoKB sync) and pharmacologic class. |
| `relationship` | `sensitive`, `resistant`, `partial_response`, or `dose_adjustment`. |
| `evidence_level` | Evidence tier (`1A`, `2A`, `2B`, `3`, or OncoKB-mapped `1`, `2A`, `2B`, `3A`, `3B`, `4`, `R1`, `R2`). |
| `mechanism`, `indication`, `source`, `source_url` | Mechanistic summary, approved or off-label indication, and source label (`oncokb`, `fda`, `nccn`, `manual`). |
| `oncokb_last_synced_at`, `last_verified_at` | Timestamps of the last OncoKB sync and verification. |

### Static radiogenomics reference endpoint

A separate route, `GET /api/radiogenomics/variant-drug-interactions`, returns a hardcoded 23-entry reference array (filterable by `gene` substring, `drug` substring, and exact `relationship`), independent of `clinical.gene_drug_interactions`.

## Method

### Optional OncoKB synchronization (`OncoKbService`)

When `services.oncokb.token` is configured outside isolated synthetic beta deployments, `OncoKbService::syncInteractions` iterates over every distinct `gene` currently in `clinical.gene_drug_interactions`, calls `GET https://www.oncokb.org/api/v1/genes/{gene}/variants`, maps OncoKB evidence levels via `LEVEL_MAP`, assigns `relationship = 'resistant'` for `R1` and `R2` and `'sensitive'` for all other mapped levels, and upserts rows keyed by `(gene, variant_pattern = '*', drug)`. Unknown OncoKB levels are skipped. When no token is configured, `syncInteractions` logs a warning and returns `skipped = 'no_token'`.

```text
OncoKB level mapping (OncoKbService::LEVEL_MAP):
  LEVEL_1  -> 1  (sensitive)     LEVEL_3B -> 3B (sensitive)
  LEVEL_2A -> 2A (sensitive)     LEVEL_4  -> 4  (sensitive)
  LEVEL_2B -> 2B (sensitive)     LEVEL_R1 -> R1 (resistant)
  LEVEL_3A -> 3A (sensitive)     LEVEL_R2 -> R2 (resistant)
```

## Interpretation

Gene-level matching does not verify tumor histology, line of therapy, or allele-specific exclusions. When `variant_pattern` is populated in `clinical.gene_drug_interactions` (such as `G12C` for *KRAS* and sotorasib), downstream patient correlation in `RadiogenomicsService` checks only the gene symbol and the protein change, not the tumor type or line of therapy.

## Limits

- **No OncoKB live sync in synthetic beta.** `OncoKbService` requires an external OncoKB token and network access, neither of which is active in synthetic beta; interactions come from the 42 seeded rows.
- **Gene-level granularity in OncoKB upserts.** `OncoKbService::parseAndUpsertTreatments` stores `variant_pattern = '*'` for all synced rows, departing from OncoKB's alteration- and tumor-type-specific level assignments [1] by collapsing synced entries onto the gene level.
- **Two separate interaction sources.** `GET /api/genomics/interactions` reads the database (`42` seeded rows) while `GET /api/radiogenomics/variant-drug-interactions` returns a hardcoded `23`-row PHP array.

## Access and audit

- `GET /api/genomics/interactions` requires `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:genomics` (`phi.access`).
- `GET /api/radiogenomics/variant-drug-interactions` requires `auth:sanctum`, `RequireAssignedAccount`, `throttle:api`, and `audit.phi:radiogenomics` (`phi.access`).

Related capabilities: [Radiogenomics](/handbook/radiogenomics), [Genomic tumor board](/handbook/genomic-tumor-board), [Variant table and actionability](/handbook/variant-table-and-actionability).

## References

1. Chakravarty D, Gao J, Phillips SM, et al. OncoKB: A precision oncology knowledge base. *JCO Precision Oncology*. 2017. doi:10.1200/PO.17.00011 (PMID: 28890946).

## Implementation sources

- `backend/app/Http/Controllers/GenomicsController.php` (`interactions`)
- `backend/app/Http/Controllers/RadiogenomicsController.php` (`variantDrugInteractions`)
- `backend/app/Services/Genomics/OncoKbService.php` (`LEVEL_MAP`, `RESISTANCE_LEVELS`, `syncInteractions`, `parseAndUpsertTreatments`)
- `backend/database/seeders/GeneDrugInteractionSeeder.php`
- `backend/routes/api.php` (Genomics and radiogenomics route groups)
- `frontend/src/features/genomics/components/DrugReferenceTab.tsx` (`DrugReferenceTab`)
- `frontend/src/features/genomics/components/DrugAssociationList.tsx`
- `frontend/src/features/genomics/components/EvidenceBadge.tsx`
