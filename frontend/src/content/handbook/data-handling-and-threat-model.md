---
id: data-handling-and-threat-model
title: Data handling and threat model
section: Administration and security
order: 1050
status: available
summary: Trust boundaries, browser security headers, internal service authentication, PHI sanitization, and cloud safety filtering across Aurora.
---

## Purpose

Aurora processes clinical narratives, genomic variants, imaging metadata, and team messages across a browser client, a Laravel API, a FastAPI AI service, PostgreSQL, Redis, and optional external integrations. This page documents the security controls implemented in code and the explicit trust-boundary decisions recorded in `docs/security/threat-model.md` and `docs/security/data-handling.md` so reviewers and operators know what the software enforces and what remains an institutional decision.

## Using it

1. Never enter real patient records, personal contact details, real DICOM scanner files, or real account passwords into the synthetic beta acceptance environment.
2. Review the synthetic isolation boundary before enabling any connected integration (`BETA_SYNTHETIC`, discovery channels, federation, or cloud AI providers).
3. Treat downloaded exports (FHIR bundles, Phenopackets, CSVs, PDFs, and case documents) as identified protected health information (PHI) once saved locally.
4. Consult `docs/security/threat-model.md` and `docs/security/data-handling.md` during institutional security review before connecting external identity providers, PACS servers, or cloud models.

## Data

- **Core trust decisions (`docs/security/threat-model.md`):**
  - **D1 (open clinical workspace):** signed-in clinical users share read access to the patient roster, imaging metadata, genomic variants, and diagnostic odysseys, compensated by `audit.phi:*` logging. Cases are restricted to case creator, team, and administrators (`CasePolicy`).
  - **D2 (internal identification and restricted external sharing):** internal records and clinician-initiated exports may remain identified, while external discovery ([Beacon v2](/handbook/beacon-v2), [Matchmaker Exchange](/handbook/matchmaker-exchange)) and [Federation](/handbook/federation) enforce separate opt-in consent, k-anonymity, and disclosure logging gates.
- **Storage classes (`docs/security/data-handling.md`):** clinical, genomic, imaging, case, and audit tables live in PostgreSQL; Commons attachments and genomic uploads live on private local storage; user avatars live on a public file volume behind a constrained avatar route (never upload personal or patient photos); temporary AI draft snapshots are encrypted in cache.

## Method

### Browser and transport hardening (`SecurityHeaders`)

Every Laravel response sets six HTTP security headers:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `X-XSS-Protection: 1; mode=block`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Strict-Transport-Security: max-age=31536000; includeSubDomains`

In non-local environments, `Content-Security-Policy` locks scripts to `'self'` (no `'unsafe-inline'` or `'unsafe-eval'`), blocks plugins (`object-src 'none'`), prevents framing (`frame-ancestors 'none'`), restricts `base-uri` and `form-action` to `'self'`, and allows WebSocket connections over `ws:` / `wss:`. In `local` development, only Vite (`localhost:5173`) and an explicitly configured loopback Reverb socket are added.

### Laravel-to-AI service boundary (`ai/app/service_access.py`)

Every FastAPI route except `/api/ai/health` and `/internal/metrics` passes through `require_application`, which checks a shared bearer token (`settings.ai_service_token`) using constant-time `secrets.compare_digest`. If the configured token is shorter than 32 characters, the AI service fails closed with HTTP 503 (`Service unavailable`) rather than accepting weak or empty tokens.

### Cloud LLM safety filter and PHI sanitizer

Before any context leaves the local environment toward a cloud model, Aurora provides two defense-in-depth modules in `ai/app/routing/` aimed at removing direct identifiers enumerated in the HIPAA Privacy Rule Safe Harbor standard (45 CFR 164.514(b)(2)) [1]:

1. **`PHISanitizer` (`phi_sanitizer.py`):** scans text with five ordered regex rules (`ssn`, `email`, `phone`, `mrn`, `dob`) plus optional spaCy `en_core_web_sm` `PERSON` named-entity recognition (`use_ner = True`), deduplicates overlapping spans, replaces matches with `[REDACTED]`, and records a SHA-256 hash of the original text. To prevent false positives on clinical vocabulary IDs, `mrn` matches are suppressed when a 60-character context window contains clinical vocabulary terms (`snomed`, `icd-10`, `loinc`, `rxnorm`, `omop`, `concept_id`, and 13 related terms).
2. **`CloudSafetyFilter` (`cloud_safety.py`):** inspects each `ContextPiece` by memory tier:
   - `working`, `page`, `semantic`, and `institutional` tiers pass unconditionally.
   - `episodic` conversation history is rejected if any of 9 individual-identifier regexes match (`person_id`, `visit_occurrence_id`, `birth_datetime`, `patient_id`, `subject_id`, `condition_occurrence_id`, `drug_exposure_id`, `measurement_id`, `observation_id`).
   - `live` pieces are rejected if `source` is in `CLOUD_BLOCKED_SOURCES` (25 OMOP CDM, death, survey, raw, and staging tables), accepted if in `CLOUD_SAFE_SOURCES` (19 aggregate/vocabulary/help sources), and otherwise scanned with the 9 individual-identifier regexes.

### Worked example

Executed against `PHISanitizer(use_ner=False).scan(...)` via `ai/.venv/bin/python` on the synthetic string:

```text
Input:    "Patient MRN: 12345678, DOB: 04/12/1968, SSN 123-45-6789, phone (555) 234-5678, email john.smith@example.org; SNOMED concept_id 12345678."
Detected: phi_detected = True, redaction_count = 5
Findings: mrn ("MRN: 12345678"), dob ("DOB: 04/12/1968"), ssn ("123-45-6789"), phone ("phone (555) 234-5678"), email ("john.smith@example.org")
Redacted: "Patient [REDACTED], [REDACTED], SSN [REDACTED], [REDACTED], email [REDACTED]; SNOMED concept_id 12345678."
```

All five direct identifiers are redacted while `SNOMED concept_id 12345678` is preserved intact.

## Interpretation

No automated sanitizer or regex filter guarantees zero PHI leakage on arbitrary clinical free text (for example, rare diagnoses, unusual dates, hospital names, or unformatted names when NER is off). Institutional approval is required before enabling any external model provider, external PACS, or external discovery peer with real patient data.

## Limits

- `PHISanitizer` departs from complete HIPAA Safe Harbor de-identification [1] (which specifies 18 identifier categories): its regexes cover only SSN, email, phone, MRN, and `MM/DD/YYYY` dates of birth, omitting ISO `YYYY-MM-DD` dates, geographic subdivisions, device/account identifiers, and person names when `use_ner = False`; with `use_ner = True`, detection depends on spaCy `en_core_web_sm` recall on clinical prose.
- `CloudSafetyFilter` defaults to allowing `live` pieces from unknown sources that do not match the 9 SQL/CDM identifier regexes, and passes `working`, `page`, `semantic`, and `institutional` tiers without content scanning.
- User avatars are served from a public file volume and must never contain patient or personal photographs.
- General `LogPhiAccess` audit writes are best-effort; alert monitoring on audit write failures is an operational requirement.
- Production `Content-Security-Policy` currently includes `https://fonts.googleapis.com` in `style-src` and `https://fonts.gstatic.com` in `font-src` (`SecurityHeaders.php`), and allows `'unsafe-inline'` in `style-src`.

## Access and audit

Security headers apply globally via `backend/bootstrap/app.php`. Internal Laravel-to-AI requests require the `>= 32`-character `ai_service_token`. External discovery and federation boundaries enforce separate per-channel opt-in consent, k-anonymity, Ed25519 signing, and disclosure logging as detailed in [Discovery consent and disclosures](/handbook/discovery-consent-and-disclosures) and [Federation](/handbook/federation).

Related pages: [Synthetic data and intended use](/handbook/synthetic-data-and-intended-use), [Accounts and sign-in](/handbook/accounts-and-sign-in), [Audit log](/handbook/audit-log), [Discovery consent and disclosures](/handbook/discovery-consent-and-disclosures).

## References

1. U.S. Department of Health and Human Services. *Standards for Privacy of Individually Identifiable Health Information: Other Requirements Relating to Uses and Disclosures of Protected Health Information (HIPAA Safe Harbor)*, 45 CFR 164.514(b)(2).

## Implementation sources

- `docs/security/threat-model.md` (trust boundaries D1, D2, and residual controls)
- `docs/security/data-handling.md` (data inventory and external connections)
- `backend/app/Http/Middleware/SecurityHeaders.php` (`SecurityHeaders`)
- `backend/bootstrap/app.php` (global middleware stack and exception rendering)
- `ai/app/service_access.py` (`install`, `require_application`)
- `ai/app/routing/phi_sanitizer.py` (`PHISanitizer`, `PHI_PATTERNS`, `CLINICAL_CONTEXT_TERMS`)
- `ai/app/routing/cloud_safety.py` (`CloudSafetyFilter`, `CLOUD_SAFE_SOURCES`, `CLOUD_BLOCKED_SOURCES`, `INDIVIDUAL_DATA_PATTERNS`)
