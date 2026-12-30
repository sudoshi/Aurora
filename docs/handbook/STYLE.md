# Aurora Handbook: style and evidence standard

This standard is binding for every page of the Aurora Handbook. The handbook is the
reference work for what Aurora does, how each result is computed, and where each
capability stops. It is read inside the application at `/handbook`, by clinicians,
informaticians, reviewers and engineers. The canonical text lives in
`frontend/src/content/handbook/`, one Markdown file per page.

## 1. Evidence rules

1. **The code is the authority.** Every statement about behaviour must be confirmed in the
   source as it stands now. Plans, devlogs and older specifications are not evidence.
2. **Cite the implementation.** End each page with a `## Implementation sources` section
   listing the files (repository-relative path, with class or function) that support it.
3. **State algorithms exactly.** Give the formula, the constants, the thresholds, the
   ordering of rules and the handling of missing data, with values copied from the code.
   Define every symbol. Use fenced `text` blocks for formulas; do not use LaTeX.
4. **Cite literature only when verified.** Published criteria (RECIST 1.1, ACMG/AMP 2015,
   Tavtigian points, HPO, GA4GH Phenopackets, Beacon v2, MME and so on) carry a numbered
   reference with authors, title, journal, year and DOI or PMID. Open the DOI or PubMed
   record and confirm it before citing it. If it cannot be confirmed, leave it out.
5. **Report divergence from the published method.** If the code implements part of a
   standard, say which part, and what is missing.
6. **Separate three states**, using these exact words: `available` (works in the synthetic
   beta), `limited` (works with a stated restriction), `disconnected` (built, but its
   external service is switched off in the beta).
7. **Never imply clinical validation.** No claim of accuracy, performance or benefit
   without a measurement in the repository, named with its date and sample.
8. **No invented numbers, screenshots, quotations, users or institutions.**

## 2. Page anatomy

Front matter is required and is validated by a test:

```yaml
---
id: variant-classification        # kebab-case, equals the filename
title: Variant classification
section: Genomic medicine         # one of the sections in part 4
order: 320                        # sorts the handbook
route: /genomics                  # where the capability is used; omit if none
status: available                 # available | limited | disconnected
summary: One sentence, at most 160 characters, saying what the capability does.
---
```

Then, in this order. Omit a heading only when it truly has no content.

| Heading | Content |
|---|---|
| `## Purpose` | The clinical or operational question the capability answers. One or two paragraphs. |
| `## Using it` | What the reader does, in order, with exact on-screen labels. |
| `## Data` | Inputs, outputs, units, vocabularies, and the tables that hold them. |
| `## Method` | The algorithm or rule set, stated to the standard in 1.3. |
| `## Interpretation` | How to read the result, and the errors a careful reader could make. |
| `## Limits` | Known gaps, unsupported inputs, behaviour when a service is disconnected. |
| `## Access and audit` | Permissions, roles, rate limits, what is written to the audit log. |
| `## References` | Numbered, verified literature. |
| `## Implementation sources` | Files that support the page. |

## 3. Prose

- Formal, declarative and exact, in the register of a methods section. Third person or
  imperative. Present tense.
- One claim per sentence. Prefer the specific noun and the measured quantity.
- Define an abbreviation at first use on each page. Use clinical and OMOP terms correctly:
  *concept*, *domain*, *era*, *visit occurrence*, *variant of uncertain significance*.
- Sentence case for all headings and labels. American spelling. SI or conventional clinical
  units, always written with the value.
- Gene symbols in italics (*BRCA1*); proteins in roman; variants in HGVS form where the data
  hold it.
- No promotional language: not "powerful", "seamless", "cutting-edge", "robust",
  "comprehensive", "state-of-the-art", "leverages", "unlocks", "empowers".
- No exclamation marks, no emoji, no em dashes, no rhetorical questions, no filler openings.
- Tables for enumerations and thresholds. Paragraphs for reasoning. Bullets only for true
  lists. Do not write a page of bullets.
- Do not use an H1; the application prints the title from the front matter.
- Link related pages as `[Response assessment](/handbook/response-assessment)`.

## 4. Sections

`Orientation` · `Patient record` · `Case review` · `Genomic medicine` · `Imaging` ·
`Rare disease` · `Similarity and outcomes` · `Assistance` · `Collaboration` ·
`Interoperability` · `Administration and security`

## 5. Review before release

Each page is read twice against the code: once by the author, once from a cold start in a
separate pass that tries to falsify every number, threshold, label and permission. Record
the second pass in `docs/handbook/REVIEW.md` as a table: page, date, claims checked,
corrections made.
