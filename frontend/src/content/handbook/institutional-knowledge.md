---
id: institutional-knowledge
title: Institutional knowledge
section: Assistance
order: 750
status: disconnected
summary: Implements sharing-gated institutional knowledge capture, semantic artifact surfacing, and FAQ promotion modules in the AI service, awaiting database tables.
---

## Purpose

Institutional knowledge (`ai/app/institutional/`) provides an internal Python framework for capturing reusable clinical workflow artifacts (case patterns, analysis configurations, clinician corrections to Abby, data-quality findings, and promoted frequently asked questions (FAQs)) and surfacing relevant prior artifacts via `pgvector` cosine distance.

This capability is `disconnected` in the current codebase: Aurora's database migrations do not yet create its storage tables (`app.abby_knowledge_artifacts`, `app.abby_corrections`, `app.abby_data_findings`), and no HTTP router exposes these classes to the browser.

## Data

Expected PostgreSQL tables referenced by `ai/app/institutional/`:

| Target table | Written by | Status in migrations |
|---|---|---|
| `app.abby_knowledge_artifacts` | `KnowledgeCapture::_store`, `FAQPromoter::check_and_promote` | Not yet created by Laravel migrations |
| `app.abby_corrections` | `KnowledgeCapture::capture_correction` | Not yet created by Laravel migrations |
| `app.abby_data_findings` | `KnowledgeCapture::capture_data_finding` | Not yet created by Laravel migrations |
| `app.abby_messages`, `app.abby_conversations` | Read by `FAQPromoter::check_and_promote` | Present in `app` schema |

## Method

### Explicit sharing approval gate (`require_sharing_approval`)

Because captured artifacts can be surfaced to other clinicians, every capture method in `KnowledgeCapture` (`capture_case_creation`, `capture_analysis_completion`, `capture_correction`, `capture_data_finding`) and `FAQPromoter::check_and_promote` defaults to `approved_for_sharing = False` and raises `SharingNotApproved` unless called explicitly with `approved_for_sharing = True`.

### Semantic surfacing (`KnowledgeSurfacer`)

`KnowledgeSurfacer::suggest(query, max_results = 5, max_distance = 0.5)` calls `KnowledgeCapture::search_similar` (ordering `status = 'active'` artifacts with non-null embeddings by `pgvector` cosine distance `embedding <=> query_embedding`) and discards any artifact with `distance > max_distance`. When no embedder is configured, `search_similar` returns `[]`; if embedding fails, it raises `StoreUnavailable`.

### FAQ auto-promotion (`FAQPromoter`)

`check_and_promote(question, answer, approved_for_sharing = True)` escapes `%`, `_`, and `\` in the first 100 characters of `question`, counts distinct `user_id` values in `app.abby_conversations` joined with `app.abby_messages` (`role = 'user'`) matching `ILIKE`, and inserts an active `faq` row (title max 255 chars, summary max 1,000 chars) once distinct users reach `threshold` (default `settings.institutional_faq_threshold`, typically `3`).

## Interpretation

Until the backing tables are migrated and an approved HTTP workflow is wired, calling any persistence or query method in `ai/app/institutional/` raises `StoreUnavailable` through the `visible_failure` context manager rather than failing silently. For live team documentation today, use [Wiki, announcements, and reviews](/handbook/wiki-announcements-and-reviews) in Commons.

## Limits

- **No database migrations or HTTP endpoints.** `app.abby_knowledge_artifacts`, `app.abby_corrections`, and `app.abby_data_findings` do not exist in `backend/database/migrations/`, and `ai/app/main.py` mounts no institutional-knowledge router.
- `FAQPromoter::check_and_promote` matches questions by literal substring over the first 100 characters (`ILIKE`), so paraphrased questions are not grouped together.

## Access and audit

Not exposed over HTTP. Programmatic calls enforce `approved_for_sharing = True` before any write and wrap database errors in `StoreUnavailable` via `visible_failure`.

Related capabilities: [Abby assistant](/handbook/abby-assistant), [Wiki, announcements, and reviews](/handbook/wiki-announcements-and-reviews), [Agency plans and dry run](/handbook/agency-plans-and-dry-run).

## Implementation sources

- `ai/app/institutional/knowledge_capture.py` (`KnowledgeArtifact`, `KnowledgeCapture`)
- `ai/app/institutional/knowledge_surfacing.py` (`KnowledgeSurfacer`)
- `ai/app/institutional/faq_promoter.py` (`FAQPromoter`)
- `ai/app/institutional/sharing.py` (`require_sharing_approval`)
- `ai/app/main.py` (mounted FastAPI routers)
