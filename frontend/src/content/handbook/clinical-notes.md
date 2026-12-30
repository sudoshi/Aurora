---
id: clinical-notes
title: Clinical notes
section: Patient record
order: 140
route: /profiles
status: available
summary: Displays paginated two-pane clinical notes for a patient and provides optional rule-based clinical entity extraction with clause negation and SapBERT linking.
---

## Purpose

Clinical notes give reviewers direct access to unstructured clinical narratives (such as progress notes, pathology reports, consultation summaries, and discharge documents) attached to a patient record. Separately, Aurora's artificial intelligence (AI) service provides a rule-based clinical natural language processing (NLP) extraction endpoint that identifies mentions of diagnoses, medications, procedures, laboratory tests, and anatomy with clause-bounded negation flags and optional concept linking.

## Using it

1. Open a patient record from `Patients` and choose `Notes` in the patient record navigation list.
2. Browse the reverse-chronological note index on the left pane and select any note to read its full text in the right pane.
3. Move between pages of notes using `Newer` and `Older` controls when the patient has more than one page of notes.
4. Inspect the selected note's type, authored date, and author above the full note text.
5. Open the note's action menu (`Flag for review`, `Create task`, or `Discuss`) to open `Team activity` (`Ctrl+Shift+C`) anchored to `general:<note_id>`.

## Data

### Stored clinical notes (`clinical.clinical_notes`)

`GET /api/patients/{patient}/notes` accepts `page` and `per_page` (default `50`, capped at `100`) and returns paginated rows ordered by `authored_at DESC`:

| Field | Meaning |
|---|---|
| `id`, `patient_id`, `visit_id` | Note identifier, owning patient, and optional linked visit occurrence. |
| `note_type`, `title` | Humanized note type and heading (falls back to humanized `note_type` when `title` is blank). |
| `author`, `authored_at` | Author name and authoring timestamp. |
| `content` | Complete plain-text clinical narrative rendered in full in the reading pane. |

### Clinical NLP extraction service

`POST /api/ai/nlp/extract` (single text, `1` to `50,000` characters) and `POST /api/ai/nlp/extract-batch` (`1` to `50` texts) accept `text` (or `texts`) and `link_concepts` (boolean, default `true`), returning `entities` with `text`, `start`, `end`, `label`, `concept_id`, `concept_name`, `confidence`, `negated`, and `context`.

## Method

### Two-pane note reader (`PatientNotesTab`)

`PatientNotesTab` renders the current page's note list (`notes-index`) beside the selected note's full body (`note-body`), defaulting to the newest note on the current page (`data.data[0]`). Switching pages via `Newer` / `Older` resets the open note to the first item of the newly loaded page.

### Rule-based entity extraction and negation (`ClinicalNlpService`)

`ai/app/services/clinical_nlp.py` matches case-insensitive regular expressions across five entity labels (`DIAGNOSIS`, `MEDICATION`, `PROCEDURE`, `LAB_TEST`, `ANATOMY`), deduplicates overlapping spans of the same label by keeping the longest match (`_without_overlaps`), sorts matches by `start` offset, extracts a `+/- 100`-character context window, and checks for negation phrases (`no`, `not`, `without`, `denies`, `denied`, `negative for`, `absence of`, `ruled out`, `no evidence of`, `unlikely`, `never`) within the current clause inside a 50-character prefix before each span (a simplified pre-entity negation rule inspired by NegEx [1]), followed by optional concept linking using SapBERT embeddings [2]:

```text
Symbols:
  T = input clinical text
  [start, end) = character span of matched entity (capture group 1 if present, else full match)
  CLAUSE_BREAK = [.!?] followed by space and a capital, digit or bullet;
                 [;:] followed by space; a newline before a capital, digit,
                 bullet or empty line; or the whole words but, however,
                 although, except, yet (not "yet" in "not yet")

Negation rule:
  offset       = max(0, start - 50)
  clause_start = offset updated to offset + boundary.end() for each CLAUSE_BREAK
                 match in T[offset : start + 1] whose end <= start
  prefix       = T[clause_start : start]
  negated      = true if prefix matches any negation pattern; false otherwise

Overlap deduplication (_without_overlaps):
  Sort matches by length descending, then start ascending.
  Drop any match overlapping an already-kept match of the same label.
  Return remaining entities sorted by start ascending.

Concept linking (when link_concepts = true):
  For each extracted entity:
    Encode entity.text via SapBERTService.encode_single
    Query nearest vector (top_k = 1) via search_nearest
    Attach concept_id, concept_name, and similarity as confidence (silent fallback to null/0.0 on error)
```

### Worked example

Executed against `ClinicalNlpService.extract_entities` via `ai/.venv/bin/python` on `"No fever. Pneumonia confirmed; denies pain but has asthma. Patient uses no sig. lung meds; not yet on metformin."`:

```text
Extracted entities (sorted by start offset):
  1. DIAGNOSIS   "Pneumonia"  [10:19]  negated = False  ("." before capital "P" ends "No fever.")
  2. DIAGNOSIS   "asthma"     [51:57]  negated = False  ("but" ends "denies pain")
  3. ANATOMY     "lung"       [80:84]  negated = True   ("sig." before lowercase "l" stays one clause)
  4. MEDICATION  "metformin"  [102:111] negated = True  ("not yet" preserves negation)
```

`_CLAUSE_BREAK` ends negation at sentence stops before capitals and at conjunctions (`but`), keeps abbreviations such as `"sig. lung"` inside the same clause, and preserves `"not yet"` negation via `(?<!not )yet`. `_without_overlaps` retains only the longest match whenever two patterns of the same label overlap.

## Interpretation

Negation detection stops at punctuation, newlines, and conjunctions (`but`, `however`, `although`, `except`, `yet`) within the 50-character prefix, preventing cross-sentence false negations. Comma-separated lists inside one clause still share negation scope, and post-entity negation cues (such as `"pneumonia ruled out"`) are not checked. Concept linking returns the single nearest vocabulary neighbor (`top_k = 1`) with no minimum similarity cutoff, so low-confidence links require human verification.

## Limits

- The `Notes` view displays stored text and does not invoke the clinical NLP extraction endpoint automatically.
- `ClinicalNlpService` uses a small fixed regular-expression list for common English diagnoses, drug suffixes, procedures, laboratory tests, and body sites; it is not a validated clinical named-entity recognizer and misses uncommon terms, misspellings, and abbreviations outside its pattern table.
- Negation detection departs from full NegEx [1] by checking only 11 pre-entity patterns within a fixed 50-character clause prefix; post-entity negation cues (such as `"pneumonia ruled out"`), pseudo-negation triggers, and comma-separated clause shifts are not parsed.
- Concept linking queries the single nearest SapBERT vector (`top_k = 1`) [2] without a similarity threshold and silently swallows exceptions if model weights or the concept vector index are unavailable, returning `concept_id = null` and `confidence = 0.0`.

## Access and audit

- `GET /api/patients/{patient}/notes` requires `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:patients` (`LogPhiAccess`, `phi.access`).
- Proxied NLP endpoints under `/api/ai/nlp/*` require `auth:sanctum`, `RequireAssignedAccount`, `throttle:30,1` (30 requests per minute), and `audit.phi:ai` (`phi.write`).

Related capabilities: [Patient timeline](/handbook/patient-timeline), [Flags and tasks](/handbook/flags-and-tasks), [Imaging studies](/handbook/imaging-studies).

## References

1. Chapman WW, Bridewell W, Hanbury P, Cooper GF, Buchanan BG. A simple algorithm for identifying negated findings and diseases in discharge summaries. *Journal of Biomedical Informatics*. 2001;34(5):301-310. doi:10.1006/jbin.2001.1029 (PMID: 12123149).
2. Liu F, Shareghi E, Meng Z, Basaldella M, Collier N. Self-alignment pretraining for biomedical entity representations. In: *Proceedings of the 2021 Conference of the North American Chapter of the Association for Computational Linguistics: Human Language Technologies (NAACL)*. 2021:4228-4238. doi:10.18653/v1/2021.naacl-main.334.

## Implementation sources

- `backend/app/Http/Controllers/PatientController.php` (`notes`)
- `frontend/src/features/patient-profile/components/PatientNotesTab.tsx` (`PatientNotesTab`)
- `ai/app/routers/clinical_nlp.py` (`extract_entities`, `extract_batch`)
- `ai/app/services/clinical_nlp.py` (`ClinicalNlpService::extract_entities`, `extract_and_link`, `_is_negated`, `_without_overlaps`, `_CLAUSE_BREAK`, `_MEDICAL_PATTERNS`, `_NEGATION_PATTERNS`)
- `backend/routes/api.php` (Patient and AI proxy route groups)
