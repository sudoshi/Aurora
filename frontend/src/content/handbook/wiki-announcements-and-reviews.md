---
id: wiki-announcements-and-reviews
title: Wiki, announcements, and reviews
section: Collaboration
order: 820
route: /commons
status: available
summary: Versioned team wiki articles, categorized workspace announcements with bookmarks, and message-level peer review requests inside Commons.
---

## Purpose

Beyond chat, clinical teams need durable reference pages, broadcast notices that do not scroll out of sight, and formal sign-off on specific messages or findings. Commons provides three structured tools for these workflows: `Knowledge Base` (wiki articles with revision history), `Announcements` (categorized notices with optional expiration and bookmarking), and `Reviews` (message-level review requests with approve or request-changes resolution).

## Using it

1. Open `Commons` from the left sidebar under `Work`.
2. Select `Knowledge Base` in the Commons sidebar to browse, search, filter by tag, create, or edit wiki articles.
3. Open any wiki article to inspect its revision history, saved on each body change and on any edit with a change note.
4. Select `Announcements` in the Commons sidebar to read active notices, filter by category, bookmark an announcement, or post a new announcement with optional pinning and expiration.
5. Inside any channel, use `Message actions` on a message to request a review, or open the `Reviews` tab in channel details to view pending and resolved review requests and approve or ask for changes with a comment.
6. Select `Activity` in the Commons sidebar (or the `Activity` tab inside channel details) to view recorded pins, review requests and outcomes, announcements, and wiki article creations or edits.

## Data

Each workflow writes to dedicated `commons_*` tables in PostgreSQL:

- **Wiki (`commons_wiki_articles`, `commons_wiki_revisions`):** article `title`, unique `slug`, `body` (up to 50,000 characters), JSON `tags`, `created_by`, and `updated_by`; each revision records the `article_id`, snapshot `body`, `edited_by`, and timestamp.
- **Announcements (`commons_announcements`, `commons_announcement_bookmarks`):** `title`, `body` (up to 10,000 characters), `category` (`general`, `study_recruitment`, `data_update`, `milestone`, or `policy`), optional `channel_id`, `is_pinned`, `expires_at`, `created_by`, and per-user bookmark rows.
- **Reviews (`commons_review_requests`):** `channel_id`, `message_id`, `requested_by`, optional `reviewer_id`, `status` (`pending`, `approved`, or `changes_requested`), `comment` (up to 1,000 characters), and `resolved_at`.

## Method

### Wiki articles

Creating a wiki article generates a URL slug from the title and appends a numeric suffix if the slug already exists. On creation, `WikiController::store` writes both the article and an initial `WikiRevision` row. On update (`WikiController::update`), a new `WikiRevision` row is recorded whenever the `body` field changes or an `edit_summary` is supplied; an edit of only the title or tags without a note does not create a new revision. Revision listings return up to 50 revisions ordered newest first. Listing articles supports optional PostgreSQL English full-text search across title and body (`to_tsvector('english', title || ' ' || body) @@ plainto_tsquery('english', query)`) and JSON tag filtering, capped at 50 articles.

### Announcements

`AnnouncementController::index` excludes expired notices (`expires_at` is null or strictly in the future), supports filtering by `category`, `channel_slug`, or `bookmarked`, and sorts pinned announcements ahead of unpinned ones by creation time descending. Toggling a bookmark inserts or deletes the caller's row in `commons_announcement_bookmarks`.

### Review requests and activity feed

`ReviewRequestController::store` validates that the target message belongs to the requested channel and is not deleted, and blocks creation if another `pending` review already exists for the same `message_id`. When `reviewer_id` is supplied, it calls `MessageNotifier::reviewRequested` to create a `review_assigned` notification for that reviewer (if they are not the requester, can view the channel, and have not set `notification_preference = 'none'`). Resolving a review (`PATCH /api/commons/reviews/{id}/resolve`) requires `status` to be `approved` or `changes_requested`, checks that the review is still `pending`, sets `resolved_at`, overwrites `reviewer_id` with the resolving user's ID, and calls `MessageNotifier::reviewResolved` to send a `review_resolved` notification to `requested_by` (unless self-resolved or silenced by `notification_preference = 'none'`).

`ActivityRecorder` listens on model lifecycle hooks and writes entries to `commons_activities` for pinned messages, review requests and their outcomes (`approved` or `changes_requested`), announcements, and wiki articles created or edited (`title` or `body` changed). Regular chat messages are not recorded in the activity feed, and `ActivityController::global` hides entries belonging to channels the reader cannot open.

## Interpretation

Wiki revisions capture complete body snapshots rather than incremental diffs, so each revision represents the full article text at that save point. Announcements with an `expires_at` timestamp disappear automatically from the active feed once the timestamp passes, without deleting the database row. In channel reviews, the recorded `reviewer_id` after resolution identifies who actually resolved the request, even if a different reviewer was originally nominated when the request was opened.

## Limits

- Review requests created without an assigned `reviewer_id` do not generate a `review_assigned` notification, because no specific reviewer is targeted.
- Wiki editing (`PATCH /api/commons/wiki/{slug}`) is open to any authenticated user with no author or role restriction; deletion (`DELETE /api/commons/wiki/{slug}`) is restricted to `created_by`.
- Wiki articles have no rollback button or automated diff viewer in the backend API; reverting to an earlier version requires copying text from a revision into a new edit.
- Resolving a review request (`PATCH /api/commons/reviews/{id}/resolve`) checks channel `view` access and `pending` status, and does not restrict resolution exclusively to the initially assigned `reviewer_id` or prevent self-approval by the requester.
- Wiki listings return at most 50 articles with no cursor or page pagination.

## Access and audit

All wiki, announcement, and review endpoints require Sanctum authentication (`auth:sanctum`), `RequireAssignedAccount`, and `audit.phi:commons`.

| Capability | Read access | Create | Update or resolve | Delete |
|---|---|---|---|---|
| Wiki articles | Any signed-in user | Any signed-in user | Any signed-in user | Creator only (`created_by`) |
| Announcements | Any signed-in user (channel-scoped filter optional) | Any signed-in user | Author only (`created_by`) | Author only (`created_by`) |
| Review requests | Channel `view` (`ChannelPolicy`) | Channel `view` (`ChannelPolicy`) | Channel `view` (`ChannelPolicy`) on `pending` reviews | Not supported |

Related pages: [Commons channels and threads](/handbook/commons-channels-and-threads), [Institutional knowledge](/handbook/institutional-knowledge), [Presence and notifications](/handbook/presence-and-notifications).

## Implementation sources

- `backend/app/Http/Controllers/Commons/WikiController.php` (`WikiController`)
- `backend/app/Http/Controllers/Commons/AnnouncementController.php` (`AnnouncementController`)
- `backend/app/Http/Controllers/Commons/ReviewRequestController.php` (`ReviewRequestController`)
- `backend/app/Services/Commons/MessageNotifier.php` (`MessageNotifier`, `reviewRequested`, `reviewResolved`)
- `backend/app/Services/Commons/ActivityRecorder.php` (`ActivityRecorder`)
- `backend/app/Http/Controllers/Commons/ActivityController.php` (`ActivityController`)
- `backend/app/Policies/Commons/ChannelPolicy.php` (`ChannelPolicy`)
- `backend/routes/api.php` (Commons wiki, announcements, and reviews routes)
- `frontend/src/features/commons/components/wiki/WikiPage.tsx` (`WikiPage`)
- `frontend/src/features/commons/components/announcements/AnnouncementBoard.tsx` (`AnnouncementBoard`)
- `frontend/src/features/commons/components/rightpanel/ReviewList.tsx` (`ReviewList`)
