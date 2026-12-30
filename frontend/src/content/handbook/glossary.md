---
id: glossary
title: Glossary
section: Orientation
order: 40
status: available
summary: Defines standardized clinical, genomic, imaging, Observational Medical Outcomes Partnership (OMOP), and Aurora domain terms used across the handbook.
---

## Purpose

This glossary defines recurring clinical, bioinformatics, interoperability, and platform terms used throughout the Aurora Handbook so readers across clinical, informatics, and engineering disciplines share consistent definitions.

## Data

### Clinical and Observational Medical Outcomes Partnership (OMOP) terms

| Term | Definition in Aurora |
|---|---|
| *Concept* | A standardized clinical entity identified by a vocabulary code (such as SNOMED CT, RxNorm, LOINC, or Human Phenotype Ontology) and display name (`concept_code`, `concept_name`). |
| *Domain* | The clinical event category of a record. Core patient event domains are `condition`, `medication`, `procedure`, `measurement`, `observation`, and `visit`; record references also recognize `genomic`, `imaging`, and `general`. |
| *Era* | A contiguous span of time summarizing repeated occurrences of the same condition (`condition_era`) or exposures to the same drug ingredient (`drug_era`), with `era_start`, `era_end`, and occurrence count or gap days. |
| *Visit occurrence* | A clinical encounter bounded by `admission_date` and optional `discharge_date` (`clinical.visits`), used to group concurrent events on the patient chart. |
| *Observation period* | A time interval during which a patient has clinical capture in an OMOP Common Data Model (CDM) source. |
| *Protected health information (PHI)* | Patient-identifiable clinical data; in Aurora, PHI-bearing routes carry `audit.phi:<feature>` middleware that records reads (`phi.access`) and writes (`phi.write`) without storing clinical payload values. |

### Genomic medicine terms

| Term | Definition in Aurora |
|---|---|
| *ACMG/AMP 2015* | Joint consensus sequence variant interpretation framework of the American College of Medical Genetics and Genomics and the Association for Molecular Pathology [1]. |
| *Variant of uncertain significance (VUS)* | A sequence variant whose scored evidence falls between likely benign and likely pathogenic (`0` to `5` points in Aurora's additive point scale). |
| *Human Genome Variation Society (HGVS)* | Standardized nomenclature for describing sequence variants at the genomic, coding DNA, or protein level (for example, `p.Arg175His`). |
| *ClinVar* | Public archive of human genetic variants and interpretations of clinical significance maintained by the National Center for Biotechnology Information (NCBI). |
| *Rare Exome Variant Ensemble Learner (REVEL)* | Ensemble in-silico pathogenicity score in `[0, 1]` used in Aurora to propose calibrated `PP3` and `BP4` criteria. |
| *Variant Curation Expert Panel (VCEP)* | Clinical Genome Resource (ClinGen) expert group publishing gene- and disease-specific modifications to ACMG/AMP criteria. |
| *Global Alliance for Genomics and Health (GA4GH)* | International standards organization publishing specifications implemented in Aurora, including Variant Representation Specification (VRS), Phenopackets v2, Beacon v2, and Matchmaker Exchange (MME). |

### Imaging and response terms

| Term | Definition in Aurora |
|---|---|
| *Digital Imaging and Communications in Medicine (DICOM)* | Standard format and network protocol (`DICOMweb` / `WADO-RS`) for medical image storage and retrieval. |
| *Response Evaluation Criteria in Solid Tumors (RECIST) 1.1* | Published solid-tumor response criteria using summed target-lesion diameters (`CR`, `PR`, `SD`, `PD`, `NE`) [2]; Aurora implements a target-sum subset with response from baseline and progression from the nadir. |
| *Nadir* | The smallest prior sum of target-lesion diameters recorded across a patient's longitudinal studies; not tracked by Aurora's computed RECIST engine. |
| *Not evaluable (`NE`)* | Outcome reported whenever measurements are missing, incomparable, non-millimeter, or use unsupported criteria; never coerced to zero. |

### Rare disease and interoperability terms

| Term | Definition in Aurora |
|---|---|
| *Diagnostic odyssey* | Structured rare-disease investigation tracked through a finite state machine from intake through phenotype capture, testing, matching, and resolution. |
| *Human Phenotype Ontology (HPO)* | Standardized vocabulary of human phenotypic abnormalities identified by `HP:NNNNNNN` codes [3]. |
| *Phenopacket* | GA4GH schema (`v2`) packaging a patient's demographics, observed and excluded HPO features, diseases, and genomic interpretations for exchange. |
| *Fast Healthcare Interoperability Resources (FHIR)* | Health Level Seven (HL7) standard for exchanging clinical records and genomics reports in JSON or XML. |
| *International Patient Summary (IPS)* | Minimal, non-exhaustive patient summary dataset defined by HL7 FHIR and International Organization for Standardization (ISO) 27269. |
| *Patient fingerprint* | Multi-modal fixed-length numeric vector encoding a patient's clinical, genomic, imaging, and laboratory profile for cosine-similarity patient search. |

### Aurora status states

| Status | Meaning |
|---|---|
| `available` | Operates in the synthetic beta environment without an external dependency disabled. |
| `limited` | Operates with stated functional, algorithmic, or interface restrictions. |
| `disconnected` | Built in the codebase, but its external service or network peer is switched off in the synthetic beta. |

## References

1. Richards S, Aziz N, Bale S, et al. Standards and guidelines for the interpretation of sequence variants: a joint consensus recommendation of the American College of Medical Genetics and Genomics and the Association for Molecular Pathology. *Genetics in Medicine*. 2015;17(5):405-424. doi:10.1038/gim.2015.30 (PMID: 25741868).
2. Eisenhauer EA, Therasse P, Bogaerts J, Schwartz LH, Sargent D, Ford R, et al. New response evaluation criteria in solid tumours: Revised RECIST guideline (version 1.1). *European Journal of Cancer*. 2009;45(2):228-247. doi:10.1016/j.ejca.2008.10.026 (PMID: 19097774).
3. Gargano MA, Matentzoglu N, Coleman B, et al. The Human Phenotype Ontology in 2024: phenotypes around the world. *Nucleic Acids Research*. 2024. doi:10.1093/nar/gkad1005 (PMID: 37953324).

## Implementation sources

- `docs/handbook/STYLE.md`
- `backend/app/Rules/ValidRecordRef.php` (`VALID_DOMAINS`)
- `backend/app/Contracts/ClinicalDataAdapter.php` (`PROFILE_SECTIONS`)
- `backend/app/Services/PatientEventService.php` (`SECTIONS`)
