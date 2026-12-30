---
id: variant-classification
title: Variant classification
section: Genomic medicine
order: 320
route: /genomics
status: limited
summary: Classifies germline sequence variants on the five-tier ACMG/AMP scale using the Tavtigian additive point system and clinician sign-off.
---

## Purpose

Variant classification assigns a five-tier pathogenicity call to an individual germline sequence variant in a patient record. It implements the quantitative additive point formulation of the American College of Medical Genetics and Genomics and Association for Molecular Pathology (ACMG/AMP) evidence framework [1, 2], with clinician review and sign-off required to establish a final classification.

The capability separates computed point totals from signed clinician decisions. When a curator overrides the computed tier, the system records the override reason alongside the underlying criteria and point sum.

## Using it

1. Open `Genomics` from the `Evidence` group in the left sidebar, expand a variant row, and locate `ACMG classification`.
2. When no saved classification exists yet (or after clicking `Start a new classification`), enter any available optional inputs (`Population allele frequency`, `REVEL score`, or `Protein change (HGVS)`, prefilled when present) and click `Classify variant` to evaluate automated criteria.
3. Inspect the points bar displaying the computed classification tier, signed point total, and tier cutoffs.
4. Review `Applied criteria` and remove any unconfirmed criterion that does not apply.
5. Under `Add a criterion`, choose an ACMG/AMP code, select its `Strength` (`Very strong`, `Strong`, `Moderate`, or `Supporting`), optionally enter a `Rationale (optional)`, and add it; each change recomputes the point total and tier immediately.
6. Click `Sign off`, choose the `Final classification` (entering a reason if it differs from the computed tier), and confirm; once signed off, the classification is locked and earlier classifications stay selectable under `History`.

## Data

### Inputs

| Source | Fields read | Notes |
|---|---|---|
| `clinical.genomic_variants` | `id`, `gene` (via `gene_symbol` accessor) | Target variant record; `gene` is used for gene-specification lookup and ClinVar matching. |
| `clinical.acmg_gene_specifications` | `gene_symbol`, `disease`, `vcep`, `spec_id`, `spec_version`, `criteria_overrides`, `source_url` | Optional Variant Curation Expert Panel (VCEP) threshold and applicability overrides. |
| `clinical.clinvar_variants` | `gene_symbol`, `name`, `hgvs`, `variation_id`, `is_pathogenic`, `is_current` | Current ClinVar records (`is_current = true`) used for `PS1` and `PM5` matching. |
| Classification creation payload (`POST /api/genomic-variants/{variant}/classifications`) | `population_af` (numeric, `0` to `1`), `revel` (numeric, `0` to `1`), `protein_hgvs` (string, max 200 characters) | All three fields are optional; automated evidence runs only for supplied fields in the application programming interface (API) request. |
| Criterion payload (`POST /api/classifications/{classification}/criteria`) | `code` (catalog code), `applied_strength` (`very_strong`, `strong`, `moderate`, `supporting`), `rationale` (optional string, max 2,000 characters) | Adds or updates a single criterion on the classification. |
| Confirmation payload (`POST /api/classifications/{classification}/confirm`) | `final_classification` (`pathogenic`, `likely_pathogenic`, `vus`, `likely_benign`, `benign`), `override_reason` (optional string, max 2,000 characters) | `override_reason` is required when `final_classification` differs from `computed_classification`. |

### Outputs

| Table | Key columns | Meaning |
|---|---|---|
| `clinical.variant_classifications` | `genomic_variant_id`, `gene_symbol`, `computed_classification`, `computed_points`, `final_classification`, `status`, `ruleset_version`, `gene_specification_id`, `override_reason`, `created_by`, `confirmed_by`, `confirmed_at`, `deleted_at` | Stores one classification session per row. `status` begins as `computed` and becomes `confirmed` after sign-off. `ruleset_version` defaults to `acmg-2015-svi-2020`. Supports soft deletion. |
| `clinical.classification_criteria` | `classification_id`, `code`, `applied_strength`, `points`, `data_source`, `evidence_value`, `rationale`, `set_by`, `set_by_user_id` | Stores one applied criterion per `(classification_id, code)` pair. `points` is signed (positive for pathogenic, negative for benign). `set_by` is `auto` or `curator`; `data_source` is `auto:gnomad`, `auto:insilico`, `auto:clinvar`, or `manual`. |

## Method

### Active criteria catalog

Aurora defines 26 active ACMG/AMP 2015 evidence codes (15 pathogenic and 11 benign) [1]. The catalog excludes `PP5` and `BP6`, following the 2018 Clinical Genome Resource (ClinGen) Sequence Variant Interpretation (SVI) Working Group recommendation [4]. In accordance with September 2020 ClinGen SVI guidance, `PM2` defaults to `supporting` rather than `moderate`. Code `BA1` is flagged as stand-alone benign (`standalone = true`, default strength `strong`).

| Category | Codes | Default strength | Automatable | Stand-alone |
|---|---|---|---|---|
| Pathogenic | `PVS1` | `very_strong` | No | No |
| Pathogenic | `PS1` | `strong` | Yes | No |
| Pathogenic | `PS2`, `PS3`, `PS4` | `strong` | No | No |
| Pathogenic | `PM1`, `PM3`, `PM4`, `PM6` | `moderate` | No | No |
| Pathogenic | `PM5` | `moderate` | Yes | No |
| Pathogenic | `PM2`, `PP3` | `supporting` | Yes | No |
| Pathogenic | `PP1`, `PP2`, `PP4` | `supporting` | No | No |
| Benign | `BA1` | `strong` | Yes | Yes |
| Benign | `BS1` | `strong` | Yes | No |
| Benign | `BS2`, `BS3`, `BS4` | `strong` | No | No |
| Benign | `BP4` | `supporting` | Yes | No |
| Benign | `BP1`, `BP2`, `BP3`, `BP5`, `BP7` | `supporting` | No | No |

### Point assignment and classification thresholds

Each applied criterion receives an unsigned integer magnitude from its applied strength and a sign from its catalog category (`pathogenic` or `benign`) [2]:

```text
Symbols:
  c_i           = ACMG/AMP code of applied criterion i
  s_i           = applied_strength of criterion i
                  in {very_strong, strong, moderate, supporting}
  category(c_i) = pathogenic or benign (from catalog)
  standalone(c) = true if c = BA1, false otherwise
  P             = integer total points (computed_points)

Point magnitude:
  magnitude(very_strong) = 8
  magnitude(strong)      = 4
  magnitude(moderate)    = 2
  magnitude(supporting)  = 1

Signed points and sum:
  signed_points(c_i, s_i) = +magnitude(s_i)   if category(c_i) = pathogenic
                            -magnitude(s_i)   if category(c_i) = benign

  P = sum over all applied criteria i of signed_points(c_i, s_i)

Stand-alone benign override:
  standalone_benign = true if any applied criterion i has
                      category(c_i) = benign and standalone(c_i) = true;
                      false otherwise

Tier mapping (evaluated in order):
  computed_classification =
      benign            if standalone_benign = true
      pathogenic        if standalone_benign = false and P >= 10
      likely_pathogenic if standalone_benign = false and 6 <= P <= 9
      vus               if standalone_benign = false and 0 <= P <= 5
      likely_benign     if standalone_benign = false and -6 <= P <= -1
      benign            if standalone_benign = false and P <= -7
```

When `BA1` is present, `computed_classification` is `benign` regardless of `P`, while `computed_points` continues to record the algebraic sum `P` (including `-magnitude(s)` for `BA1`). When no criteria are applied, `P = 0` and `computed_classification = vus` (variant of uncertain significance).

### Gene-specification resolution

Before evaluating automated evidence, `GeneSpecificationResolver::resolve` queries `clinical.acmg_gene_specifications` for rows matching `gene_symbol` exactly, sorts them by `spec_version` descending using semantic version comparison (`version_compare`), and reads `criteria_overrides` from the first match. When no gene specification exists or a key is omitted, baseline allele frequency (AF) thresholds apply:

| Code | Baseline AF threshold | *MYH7* seeder (`GN001` v1.0.0) | *BRCA1* seeder (`GN002` v1.0.0) |
|---|---|---|---|
| `BA1` | `> 0.05` (5%) | `> 0.001` (0.1%) | `> 0.001` (0.1%) |
| `BS1` | `> 0.01` (1%) | `> 0.0002` (0.02%) | `> 0.0001` (0.01%) |
| `PM2` | `<= 0.0001` (0.01%) | `<= 0.00004` (0.004%) | `<= 0.00002` (0.002%) |
| Disabled codes | None | `PP2` | `PP2`, `BP1` |

The two gene specifications above are defined in `AcmgGeneSpecificationSeeder`, which is invoked by `SyntheticCohortSeeder` (and is not called by `DatabaseSeeder`); baseline thresholds apply unless those specifications are seeded or inserted into `clinical.acmg_gene_specifications`. Any auto-proposed criterion whose override sets `applicable = false` is discarded before persistence.

### Automated evidence rules

At classification creation time, `AcmgAutoEvidence` evaluates up to three automated evidence sources for fields present in the request payload:

1. **Population allele frequency (`fromFrequency`, `data_source = auto:gnomad`).** Uses the resolved gene thresholds in strict `if / else if` order:

```text
Symbols:
  af  = supplied population_af (proportion in [0, 1])
  t_ba1, t_bs1, t_pm2 = resolved AF thresholds for BA1, BS1, PM2

Rule order:
  if af > t_ba1       -> propose BA1 at strength strong
  else if af > t_bs1  -> propose BS1 at strength strong
  else if af <= t_pm2 -> propose PM2 at strength supporting
  else                -> propose no criterion
```

2. **In-silico missense calibration (`fromInSilico`, `data_source = auto:insilico`).** Applies the Pejaver et al. 2022 Rare Exome Variant Ensemble Learner (REVEL) thresholds [3] in strict order:

```text
Symbols:
  r = supplied revel score in [0, 1]

Rule order:
  if r >= 0.932      -> propose PP3 at strength strong
  else if r >= 0.773 -> propose PP3 at strength moderate
  else if r >= 0.644 -> propose PP3 at strength supporting
  else if r <= 0.016 -> propose BP4 at strength strong
  else if r <= 0.183 -> propose BP4 at strength moderate
  else if r <= 0.290 -> propose BP4 at strength supporting
  else               -> propose no criterion (0.290 < r < 0.644)
```

3. **ClinVar same-residue missense match (`fromClinVar`, `data_source = auto:clinvar`).** Parses `protein_hgvs` (Human Genome Variation Society (HGVS) protein notation) with `HgvsProtein::parse`, which removes any prefix through `p.` and outer parentheses `()` and accepts only single-residue missense substitutions in three-letter (for example, `Arg175His`) or one-letter (for example, `R175H`) notation over the 20 standard amino acids. Inputs that do not parse as a simple missense substitution return no criteria. For valid missense inputs, Aurora streams all matching rows via `cursor()` from `clinical.clinvar_variants` where `is_current = true`, `gene_symbol` matches the variant gene, `is_pathogenic = true`, and the ClinVar title (`name`, or `hgvs` on older rows) contains the residue number (`LIKE '%<position>%'`), ordered deterministically by `variation_id` and `id` with no row cap. Iterating through the stream, the first row whose parsed reference amino acid, residue position, and alternate amino acid all match returns `PS1` at `strong` immediately, provided that the row records a different nucleotide change from the variant under review. The alleles must differ or, on the same genome build, the positions must differ. If the coordinates cannot establish a difference, the row is skipped, because `PS1` must not rest on the variant's own ClinVar record. If no exact match is found across the candidate set, but at least one row matches the reference amino acid and residue position with a different alternate amino acid, the method returns `PM5` at `moderate`.

### Manual edits and clinician confirmation

Adding a criterion via `POST /api/classifications/{classification}/criteria` upserts by `(classification_id, code)` with `set_by = curator` and `data_source = manual`, replacing any prior automatic or manual row for that code, and recomputes `computed_classification` and `computed_points`. Deleting a criterion removes the row and recomputes. Confirming via `POST /api/classifications/{classification}/confirm` rejects requests with Hypertext Transfer Protocol (HTTP) status 422 when `final_classification` differs from `computed_classification` and `override_reason` is empty; otherwise it sets `status = confirmed`, records `final_classification`, `confirmed_by`, and `confirmed_at`, and clears `override_reason` to `null` when the final tier matches the computed tier. Once `status = confirmed`, `ClassificationService::whileOpen` (which acquires a row lock via `VariantClassification::lockForUpdate()->findOrFail` inside a database transaction so concurrent edits and sign-off cannot race past the check) throws `ClassificationLockedException` and `addCriterion`, `destroyCriterion`, and `confirm` all return HTTP 409; revising a signed-off call requires starting a new classification row, while older rows remain in `GET /api/genomic-variants/{variant}/classifications` (ordered newest first).

### Worked example

Consider a missense variant in *TP53* evaluated against baseline thresholds (`t_ba1 = 0.05`, `t_bs1 = 0.01`, `t_pm2 = 0.0001`) with `population_af = 0.00001`, `revel = 0.85`, an established same-amino-acid pathogenic ClinVar match (`PS1` at `strong`, from a different nucleotide change), and one benign supporting criterion (`BP1` at `supporting`):

```text
Inputs:
  population_af = 0.00001  <= 0.0001  -> PM2 (supporting, pathogenic): +1
  revel         = 0.85     >= 0.773   -> PP3 (moderate, pathogenic):   +2
  PS1 (strong, pathogenic)            ->                               +4
  BP1 (supporting, benign)            ->                               -1

Calculation:
  P = (+1) + (+2) + (+4) + (-1) = +6
  standalone_benign = false
  6 <= P <= 9  ->  computed_classification = likely_pathogenic (+6 points)
```

For contrast, applying `PVS1` (`very_strong`, `+8`) together with `BA1` (`strong`, `-4`) produces `P = +4` and `standalone_benign = true`, yielding `computed_classification = benign` despite the positive point sum.

## Interpretation

Read `computed_classification` as the mechanical sum of currently attached criteria and `final_classification` as the clinician decision recorded at sign-off. A record with `status = computed` has not been reviewed or signed off.

Several pitfalls require attention when reading a classification:

- **Zero points is not evidence of uncertainty.** An empty criterion list sums to `0` points and displays `vus`. Confirm that relevant evidence codes have been evaluated before treating a variant as a variant of uncertain significance.
- **`BA1` overrides the point sum.** If `BA1` is applied alongside pathogenic criteria whose sum is non-negative, `computed_classification` is still `benign` while `computed_points` displays the signed sum.
- **No conflict or double-counting checks exist.** The engine does not prevent applying mutually contradictory codes (such as `PP3` and `BP4`) or overlapping evidence (such as `PS1` and `PM5`, or combining `PVS1` with `PP3`), nor does it restrict which strengths a curator may assign to a given code.
- **ClinVar review status is not weighted.** Automated `PS1` and `PM5` matching treats any current ClinVar row with `is_pathogenic = true` identically, regardless of assertion criteria or star rating.

## Limits

- **Divergence from published ACMG/AMP 2015 rules [1].** Aurora implements the Tavtigian additive point scale [2] rather than the original combinatorial rule tables, omits `PP5` and `BP6` [4], and does not enforce criterion combination caps, evidence-dependency rules, or per-code strength constraints.
- **Germline scope only.** Somatic variant oncogenicity frameworks (such as tier-based somatic cancer guidelines) are not implemented.
- **Automated evidence scope.** Automated evaluation covers 7 of 26 codes (`PS1`, `PM2`, `PM5`, `PP3`, `BA1`, `BS1`, `BP4`) and runs only at creation time on values supplied in the evidence form or API request body (`ClassificationService::create` does not pull population allele frequency or REVEL scores automatically from external gnomAD or dbNSFP services).
- **Missense-only ClinVar protein parsing.** Non-missense changes (nonsense, frameshift, splice, in-frame indels, synonymous) and non-canonical amino acids are not parsed by `HgvsProtein::parse` and produce no automated `PS1` or `PM5` criteria.
- **Gene-specification limitations.** `ClassificationService::create` calls `GeneSpecificationResolver::resolve($gene)` without a disease parameter, `applicable = false` overrides filter only automated criteria (not manual additions), and `AcmgGeneSpecificationSeeder` is invoked by `SyntheticCohortSeeder` rather than `DatabaseSeeder`.

## Access and audit

All seven ACMG endpoints sit inside the authenticated API group protected by `auth:sanctum`, `RequireAssignedAccount`, and `throttle:api` (300 requests per minute per authenticated user). In synthetic beta deployments (`beta.synthetic = true`), `RequireAssignedAccount` rejects inactive accounts with HTTP 401 and blocks requests with HTTP 403 until a user with `must_change_password = true` changes their initial password.

No role or permission middleware is attached to these routes; under Aurora's open clinical workspace model, any authenticated active user may read the catalog, list and create classifications, modify unconfirmed criteria, and confirm final classifications.

Every successful response (HTTP status below 400) on the routes below is logged by `audit.phi:genomics` (`LogPhiAccess`) to `app.user_audit_logs` with `feature = genomics`, `action = phi.access` for `GET` requests or `phi.write` for `POST` and `DELETE` requests, the user identifier, Internet Protocol (IP) address, user agent (truncated to 1,024 characters), timestamp, and route parameter keys (without clinical values). Audit write failures are logged as warnings and do not fail the clinical request.

| Method | Endpoint | Audit action |
|---|---|---|
| `GET` | `/api/acmg/criteria` | `phi.access` |
| `GET` | `/api/genomic-variants/{variant}/classifications` | `phi.access` |
| `POST` | `/api/genomic-variants/{variant}/classifications` | `phi.write` |
| `GET` | `/api/classifications/{classification}` | `phi.access` |
| `POST` | `/api/classifications/{classification}/criteria` | `phi.write` |
| `DELETE` | `/api/classification-criteria/{criterion}` | `phi.write` |
| `POST` | `/api/classifications/{classification}/confirm` | `phi.write` |

Related capabilities: [Variant table and actionability](/handbook/variant-table-and-actionability), [ClinVar reference](/handbook/clinvar-reference), [Reanalysis alerts](/handbook/reanalysis-alerts).

## References

1. Richards S, Aziz N, Bale S, et al. Standards and guidelines for the interpretation of sequence variants: a joint consensus recommendation of the American College of Medical Genetics and Genomics and the Association for Molecular Pathology. *Genetics in Medicine*. 2015;17(5):405-424. doi:10.1038/gim.2015.30 (PMID: 25741868).
2. Tavtigian SV, Harrison SM, Boucher KM, Biesecker LG. Fitting a naturally scaled point system to the ACMG/AMP variant classification guidelines. *Human Mutation*. 2020;41(10):1734-1737. doi:10.1002/humu.24088 (PMID: 32720330).
3. Pejaver V, Byrne AB, Feng BJ, Pagel KA, Mooney SD, Karchin R, et al. Calibration of computational tools for missense variant pathogenicity classification and ClinGen recommendations for PP3/BP4 criteria. *American Journal of Human Genetics*. 2022;109(12):2163-2177. doi:10.1016/j.ajhg.2022.10.013 (PMID: 36413997).
4. Biesecker LG, Harrison SM; ClinGen Sequence Variant Interpretation Working Group. The ACMG/AMP reputable source criteria for the interpretation of sequence variants. *Genetics in Medicine*. 2018;20(12):1687-1688. doi:10.1038/gim.2018.42 (PMID: 29543229).

## Implementation sources

- `backend/app/Services/Genomics/Acmg/AcmgStrength.php` (`AcmgStrength::points`)
- `backend/app/Services/Genomics/Acmg/AcmgCriteriaCatalog.php` (`AcmgCriteriaCatalog::all`, `category`, `defaultStrength`, `isStandalone`)
- `backend/app/Services/Genomics/Acmg/AcmgClassifier.php` (`AcmgClassifier::classify`, `fromPoints`)
- `backend/app/Services/Genomics/Acmg/GeneSpecificationResolver.php` (`GeneSpecificationResolver::resolve`, `isApplicable`)
- `backend/app/Services/Genomics/Acmg/HgvsProtein.php` (`HgvsProtein::parse`)
- `backend/app/Services/Genomics/Acmg/AcmgAutoEvidence.php` (`AcmgAutoEvidence::fromFrequency`, `fromInSilico`, `fromClinVar`, `isAnotherNucleotideChange`)
- `backend/app/Services/Genomics/Acmg/ClassificationService.php` (`ClassificationService::create`, `addCriterion`, `removeCriterion`, `whileOpen`, `recompute`, `confirm`, `persistCriterion`)
- `backend/app/Services/Genomics/Acmg/ClassificationLockedException.php` (`ClassificationLockedException`)
- `backend/app/Http/Controllers/VariantClassificationController.php` (`catalog`, `index`, `store`, `show`, `addCriterion`, `destroyCriterion`, `confirm`)
- `backend/app/Http/Requests/StoreClassificationCriterionRequest.php` (`rules`)
- `backend/app/Http/Requests/ConfirmClassificationRequest.php` (`rules`)
- `backend/app/Models/Clinical/VariantClassification.php`
- `backend/app/Models/Clinical/ClassificationCriterion.php`
- `backend/app/Models/Clinical/AcmgGeneSpecification.php`
- `backend/app/Models/Clinical/GenomicVariant.php`
- `backend/app/Models/Clinical/ClinVarVariant.php`
- `backend/database/migrations/2026_06_15_020001_create_variant_classification_tables.php`
- `backend/database/migrations/2026_06_15_020002_create_acmg_gene_specifications_table.php`
- `backend/database/seeders/AcmgGeneSpecificationSeeder.php`
- `backend/database/seeders/SyntheticCohortSeeder.php`
- `backend/database/seeders/DatabaseSeeder.php`
- `backend/routes/api.php` (ACMG variant classification route group)
- `backend/app/Http/Middleware/LogPhiAccess.php`
- `backend/app/Http/Middleware/RequireAssignedAccount.php`
- `backend/app/Providers/RouteServiceProvider.php`
- `frontend/src/features/variant-classification/components/VariantClassificationPanel.tsx`
- `frontend/src/features/variant-classification/components/EvidenceForm.tsx`
- `frontend/src/features/variant-classification/components/AcmgPointsBar.tsx`
- `frontend/src/features/variant-classification/components/ClassificationCriteriaList.tsx`
- `frontend/src/features/variant-classification/components/AddCriterionForm.tsx`
- `frontend/src/features/variant-classification/components/ConfirmClassificationDialog.tsx`
- `frontend/src/features/variant-classification/api/classificationApi.ts`
- `frontend/src/features/genomics/components/VariantExpandedRow.tsx`
