---
id: direct-messages
title: Direct messages
section: Collaboration
order: 810
route: /commons
status: available
summary: One-to-one private messaging channels between two Aurora users with deterministic deduplication and shared Commons messaging features.
---

## Purpose

Direct messages allow two Aurora users to hold a private conversation inside the audited clinical workspace without creating a shared topic channel. Because a direct message is stored as a private channel with two members, it supports threading, reactions, attachments, read tracking, and real-time delivery using the same infrastructure as team channels.

## Using it

1. Open `Commons` from the left sidebar under `Work`.
2. Select an existing conversation under `Direct messages` in the Commons sidebar.
3. To start a new direct message with any active colleague (online or offline), click `New message` beside `Direct messages` in the Commons sidebar, search by display name under `To`, and select the person; you can also click a connected teammate under `Online` or open `People` in any channel.
4. Type a message in the composer, optionally use `Attach files` or link a record, and send; use `Reply in thread`, `Add reaction`, and `Message actions` on messages as in channels.
5. Open channel details on the right to view `People`, `Pins`, `Reviews`, `Search`, `Activity`, or `Settings` for the conversation.

## Data

Direct messages reuse `commons_channels`, `commons_channel_members`, and `commons_messages` with the following distinguishing values:

- `commons_channels.type`: `'dm'`
- `commons_channels.visibility`: `'private'`
- `commons_channels.slug`: deterministic string `dm_{min_id}_{max_id}` formed from the two user IDs sorted in ascending order
- `commons_channel_members`: two member rows, one for each participant, storing individual `last_read_at` and `notification_preference` values

## Method

When a user opens or starts a direct message with another user (`POST /api/commons/dm` with `user_id`), `DirectMessageController::store` rejects self-messaging (when `user_id` equals the authenticated user's ID) and computes a canonical slug:

```text
id_low  = min(current_user_id, target_user_id)
id_high = max(current_user_id, target_user_id)
slug    = "dm_" + id_low + "_" + id_high
```

If a `dm` channel with that slug already exists, the controller returns the existing channel so that each pair of users has at most one direct-message thread. Otherwise, it creates the private `dm` channel and adds both users as members.

Listing conversations (`GET /api/commons/dm`) returns all `type = 'dm'` channels where the authenticated user is a member, ordered by latest message timestamp descending, with a default limit of 100 conversations and a maximum limit of 200. Searching colleagues in `New message` calls `GET /api/people?q=<query>` (`PeopleController::index`), which requires 2 to 80 characters, escapes `%`, `_`, and `\`, filters to active users (`is_active = true`) excluding the caller, and returns at most 15 `{id, name}` rows ordered by `name ASC, id ASC` (omitting email and sign-in fields) without requiring any case or administrator role.

All subsequent messaging, reply threading, reaction toggling, attachment upload and download, and read-marker updates flow through the standard Commons channel endpoints addressed by the `dm_{min}_{max}` slug. Posting a message invokes `MessageNotifier::messagePosted`, which creates a `dm` notification (or `thread_reply` or `mention` when more specific) for the other participant unless their `notification_preference` for the conversation is `'none'`, and broadcasts `NotificationSent`.

## Interpretation

Direct-message conversations do not appear in the public or topic channel directory (`GET /api/commons/channels` filters out `type = 'dm'`). Because both participants share the same deterministic slug, starting a conversation with a colleague who previously messaged you resumes the existing history rather than creating a duplicate channel.

## Limits

- Direct messages support exactly two participants; multi-person group direct messages are not implemented (use a private channel under [Commons channels and threads](/handbook/commons-channels-and-threads) for three or more users).
- Conversations cannot be initiated with yourself; the backend rejects requests where `user_id` equals the caller's ID.
- Message search across visible channels shares the top-level-only limitation of Commons search and does not search thread replies.

## Access and audit

Direct-message endpoints sit inside the `/api/commons` route group protected by Sanctum authentication (`auth:sanctum`), `RequireAssignedAccount`, and `audit.phi:commons`. Colleague lookup (`GET /api/people`) is available to any active signed-in user at 60 requests per minute (`throttle:60,1`) and returns only `id` and `name`. Channel access is enforced by `ChannelPolicy::view`, which restricts every private `dm` channel exclusively to its two rows in `commons_channel_members`. Other users, including administrators who are not members of that `dm` channel, cannot read its messages or download its attachments through the Commons API.

Related pages: [Commons channels and threads](/handbook/commons-channels-and-threads), [Presence and notifications](/handbook/presence-and-notifications).

## Implementation sources

- `backend/app/Http/Controllers/Commons/DirectMessageController.php` (`DirectMessageController`)
- `backend/app/Http/Controllers/PeopleController.php` (`PeopleController`, `index`)
- `backend/app/Services/Commons/MessageNotifier.php` (`MessageNotifier`, `messagePosted`)
- `backend/app/Policies/Commons/ChannelPolicy.php` (`ChannelPolicy`)
- `backend/routes/api.php` (Commons DM and people routes)
- `frontend/src/features/commons/api/directMessages.ts` (`fetchDirectMessages`, `createDirectMessage`)
- `frontend/src/features/commons/components/sidebar/ChannelList.tsx` (`ChannelList`)
- `frontend/src/features/commons/components/sidebar/NewDirectMessage.tsx` (`NewDirectMessage`)
- `frontend/src/features/commons/components/sidebar/OnlineUsers.tsx` (`OnlineUsers`)
- `frontend/src/features/collaboration/hooks/usePeopleSearch.ts` (`usePeopleSearch`)
