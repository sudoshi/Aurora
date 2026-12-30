---
id: commons-channels-and-threads
title: Commons channels and threads
section: Collaboration
order: 800
route: /commons
status: available
summary: Team messaging channels with two-level threading, reactions, pins, file attachments, object references, and PostgreSQL full-text search.
---

## Purpose

Commons provides team messaging inside Aurora so clinicians, coordinators, and informaticians can discuss patients, cases, and board logistics without moving protected health information (PHI) into external chat tools. Messages stay tied to channels, case channels, and linked platform records under Aurora authentication and audit logging.

## Using it

1. Open `Commons` from the left sidebar under `Work`.
2. Use the Commons sidebar for `Ask Abby`, `Announcements`, `Knowledge Base`, `Activity`, `Find a channel`, `Archived channels`, or `Create channel`, or open a channel under `Channels` or `Case channels`.
3. Click `Join channel` on a public channel if you are not yet a member, type a message, and optionally use `Attach files` (up to 10 megabytes) or link a case or patient record before sending.
4. Use `Reply in thread`, `Add reaction` (six emoji reactions), or `Message actions` (edit or delete your own messages, pin, or request a review).
5. Open channel details on the right and switch between `People` (where channel owners and admins can search active colleagues under `Add a person` on private channels), `Pins`, `Reviews`, `Search`, `Activity`, and `Settings`.
6. Use `Search` to find top-level messages by keyword, or open `Pins` to review pinned messages in the current channel.
7. Open `Settings` in channel details to change notification preferences, `Leave channel`, or (for channel owners and admins) edit channel details or `Archive channel`. To bring an archived channel back with its messages and members, open `Archived channels` in the sidebar and click `Restore`.

## Data

Channel and messaging state is stored in PostgreSQL tables prefixed with `commons_`:

- `commons_channels`: channel `slug`, `name`, `description`, `type` (`topic`, `case`, `custom`, or `dm`), `visibility` (`public` or `private`), `created_by`, and `archived_at`.
- `commons_channel_members`: per-user membership (`role` of `owner`, `admin`, or `member`), `notification_preference` (`all`, `mentions`, or `none`), and `last_read_at`.
- `commons_messages`: message `body` (up to 10,000 characters), `parent_id`, `depth` (`0`, `1`, or `2`), `edited_at`, and `deleted_at`.
- `commons_message_reactions`: per-user reactions limited to six allowed identifiers (`thumbsup`, `heart`, `laugh`, `surprised`, `celebrate`, `eyes`).
- `commons_pinned_messages`: channel pins recording `message_id`, `pinned_by`, and `pinned_at`.
- `commons_attachments`: metadata for files stored on the private `local` disk (`original_name`, `stored_path`, `mime_type`, `size_bytes`).
- `commons_object_references`: links from a message to a platform object (`referenceable_type`, `referenceable_id`, `display_name`).
- `commons_activities`: channel-scoped and global collaboration events.

Allowed attachment MIME types are `image/jpeg`, `image/png`, `image/gif`, `image/webp`, `application/pdf`, `text/plain`, `text/csv`, `application/json`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, and `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, with a maximum file size of 10,240 kilobytes (10 MB).

## Method

Channel visibility follows `ChannelPolicy`: any signed-in user can view a `public` channel, while a `private` channel is visible only to listed rows in `commons_channel_members`. Creating a channel assigns the creator the `owner` role. Self-joining via membership creation is allowed on `public` channels; adding another user requires channel `owner` or `admin` status (`ChannelPolicy::update`). In private channels, `Add a person` searches active colleagues via `GET /api/people?q=<query>` (`PeopleController::index`, 2 to 80 characters, up to 15 `{id, name}` results excluding the caller, requiring no case or admin role).

Archiving a channel (`ChannelController::archive`) sets `archived_at` and removes it from default listings. Passing `archived=1` to `GET /api/commons/channels` lists archived non-DM channels visible to the caller and attaches `can_restore` (`ChannelPolicy::update`). Channel owners and admins restore an archived channel via `POST /api/commons/channels/{slug}/restore` (`ChannelController::restore`), which clears `archived_at` while keeping its messages and members intact.

Messages use cursor pagination (`before` message ID, default 50 rows, maximum 100 rows) for top-level messages (`parent_id` null). Thread depth is capped at two levels:

```text
depth = 0                               if parent_id is null
depth = min(parent.depth + 1, 2)        otherwise
```

Fetching replies for a root message returns both direct replies (`depth = 1`) and replies to those replies (`depth = 2`), paginated by `per_page` (1 to 100) and `before_id`. Deleting a message performs a soft delete by setting `deleted_at`, leaving the row in place so thread structure does not break, while blocking reactions and attachment downloads on deleted messages.

Message search uses PostgreSQL full-text search with the English dictionary (`to_tsvector('english', body) @@ plainto_tsquery('english', query)`), restricted to non-deleted top-level messages (`parent_id` null) in channels visible to the caller, returning at most 50 hits for queries between 2 and 200 characters. Object reference search (`GET /api/commons/objects/search`, `ObjectReferenceController::search`) accepts `q` (2 to 100 characters, escaping `%`, `_`, and `\`) and an optional `type` (`case` or `patient`), returning up to 8 accessible cases (`ClinicalCase::accessibleTo`, matched on `title`) and up to 8 roster-visible patients (`ClinicalPatient::rosterVisible`, matched on full name or MRN). Unread counts per channel (`MemberController::unreadCounts`) count non-deleted messages authored by other users (`user_id != $user->id`) created after the member's `last_read_at` timestamp, so your own messages do not count as unread.

`ActivityRecorder` writes entries to `commons_activities` for pinned messages, review requests and their outcomes (`approved` or `changes_requested`), announcements, and wiki articles written or edited; it does not record regular messages. `ActivityController::global` filters the workspace `Activity` feed so entries tied to a channel are hidden whenever the reader cannot view that channel (`Channel::scopeVisibleTo`).

When a message is created, edited, deleted, or receives a reaction or attachment update, the backend broadcasts the corresponding Laravel Reverb event (`MessageSent`, `MessageUpdated`, `ReactionUpdated`) to other subscribers on `commons.channel.{channelId}`. Posting a message also invokes `MessageNotifier::messagePosted` to create at most one in-app notification per eligible recipient (`thread_reply`, `mention`, `dm`, or `channel_message`, respecting per-channel preferences) and broadcast `NotificationSent`; see [Presence and notifications](/handbook/presence-and-notifications).

## Interpretation

Unread counters reset for the active channel when it is opened and `markRead` updates `last_read_at`. Pinned messages remain visible in the channel's `Pins` tab until unpinned; any user who can view the channel can pin or unpin a message in it.

Mentioning `@Abby` inside a channel invokes the assistant workflow described in [Abby assistant](/handbook/abby-assistant). Object references attached to messages allow clinicians to list discussions linked to a case or patient across visible channels.

## Limits

- Full-text message search (`GET /api/commons/messages/search`) searches only top-level messages (`parent_id` null) and does not search thread replies, attachment filenames, or attachment contents.
- Thread depth is capped at `2`; replying to a depth-2 message keeps `depth = 2` rather than nesting deeper.
- Attachment uploads require the uploader to be the author of the parent message; other channel members cannot attach files to someone else's message.
- Message deletion is author-only; channel owners and admins cannot delete another member's message through the message delete endpoint.

## Access and audit

All endpoints under `/api/commons/*` require Sanctum authentication (`auth:sanctum`), an active assigned account (`RequireAssignedAccount`), and the `audit.phi:commons` middleware, which writes a `phi.access` or `phi.write` entry to `app.user_audit_logs` on every request. Channel listing excludes direct-message (`dm`) channels and hides archived channels unless `archived=1` is passed. Channel updates, archiving, restoring (`POST /api/commons/channels/{slug}/restore`), and private-channel member invitations require `owner` or `admin` membership in that channel; message edits, message deletes, attachment uploads, and attachment deletes are restricted to the message or attachment author. Colleague lookup (`GET /api/people`) is available to any active signed-in user at 60 requests per minute (`throttle:60,1`) and returns only `id` and `name`. Attachments are stored on the private `local` disk and streamed only after verifying `ChannelPolicy::view` on the parent message's channel.

Related pages: [Direct messages](/handbook/direct-messages), [Wiki, announcements, and reviews](/handbook/wiki-announcements-and-reviews), [Presence and notifications](/handbook/presence-and-notifications), [Abby assistant](/handbook/abby-assistant).

## Implementation sources

- `backend/app/Http/Controllers/Commons/ChannelController.php` (`ChannelController`, `index`, `archive`, `restore`)
- `backend/app/Http/Controllers/Commons/MessageController.php` (`MessageController`)
- `backend/app/Http/Controllers/Commons/MemberController.php` (`MemberController`)
- `backend/app/Http/Controllers/Commons/AttachmentController.php` (`AttachmentController`)
- `backend/app/Http/Controllers/Commons/PinController.php` (`PinController`)
- `backend/app/Http/Controllers/Commons/ReactionController.php` (`ReactionController`)
- `backend/app/Http/Controllers/Commons/ObjectReferenceController.php` (`ObjectReferenceController`, `search`, `discussions`)
- `backend/app/Http/Controllers/PeopleController.php` (`PeopleController`, `index`)
- `backend/app/Services/Commons/MessageNotifier.php` (`MessageNotifier`, `messagePosted`)
- `backend/app/Http/Controllers/Commons/ActivityController.php` (`ActivityController`)
- `backend/app/Services/Commons/ActivityRecorder.php` (`ActivityRecorder`)
- `backend/app/Policies/Commons/ChannelPolicy.php` (`ChannelPolicy`)
- `backend/app/Models/Commons/Reaction.php` (`Reaction::ALLOWED_EMOJI`)
- `backend/routes/api.php` (Commons and people route groups)
- `frontend/src/features/commons/components/CommonsLayout.tsx` (`CommonsLayout`)
- `frontend/src/features/commons/components/ChannelChat.tsx` (`ChannelChat`)
- `frontend/src/features/commons/components/sidebar/ChannelList.tsx` (`ChannelList`)
- `frontend/src/features/commons/components/sidebar/ArchivedChannels.tsx` (`ArchivedChannels`)
- `frontend/src/features/commons/components/rightpanel/MemberList.tsx` (`MemberList`, `AddPerson`)
- `frontend/src/features/commons/components/rightpanel/RightPanel.tsx` (`RightPanel`)
- `frontend/src/features/commons/components/rightpanel/ChannelSettings.tsx` (`ChannelSettings`)
- `frontend/src/features/commons/components/rightpanel/ActivityFeed.tsx` (`ActivityFeed`)
- `frontend/src/features/collaboration/hooks/usePeopleSearch.ts` (`usePeopleSearch`)
- `frontend/src/features/commons/api/search.ts` (`searchObjects`, `fetchObjectDiscussions`)
