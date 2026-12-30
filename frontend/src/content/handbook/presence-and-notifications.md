---
id: presence-and-notifications
title: Presence and notifications
section: Collaboration
order: 830
route: /commons
status: available
summary: Real-time online presence, typing indicators, in-app notification feed, and per-user notification preference settings via Laravel Reverb.
---

## Purpose

Real-time presence and notifications let clinicians see which teammates are currently active in Commons, receive immediate alerts when someone replies to a thread or requests attention, and control how both channel-level and account-level notifications are configured.

## Using it

1. Open `Commons` from the left sidebar under `Work`.
2. View currently connected teammates in the `Online` list at the bottom of the Commons sidebar.
3. Click the notifications bell at the top of the Commons sidebar to inspect unread counts and notifications (thread replies, mentions, direct messages, channel messages, and review requests or resolutions), or mark notifications as read.
4. Open a channel's `Settings` tab in channel details to save a per-channel preference (`Every message`, `Only when I am mentioned`, or `Nothing`).
5. Open `Settings` from the left sidebar and switch to `Notifications` to toggle `Email notifications`, `SMS notifications`, event categories under `Tell me about`, and daily digest timing, then click `Save preferences` (saved only; external email and SMS delivery are off in beta).

## Data

- **In-app notifications (`commons_notifications`):** `user_id`, `actor_id`, `type` (`'thread_reply'`, `'mention'`, `'dm'`, `'channel_message'`, `'review_assigned'`, or `'review_resolved'`), `title` (max 250 characters), `body` (max 140 characters), `channel_id`, `message_id`, and `read_at`.
- **Per-channel preferences (`commons_channel_members`):** `notification_preference` (`all`, `mentions`, or `none`) and `last_read_at`.
- **Account notification preferences (`app.users`):** `notification_email`, `notification_sms`, six boolean preference toggles (`notification_preferences`), and `daily_digest_mode` (`always` or `alerts_only`).
- **Broadcast channels (`backend/routes/channels.php`):**
  - `App.Models.User.{userId}` (private channel for per-user notifications)
  - `commons.channel.{channelId}` (private channel for live messages, edits, reactions, and client typing whispers)
  - `commons.online` (presence channel broadcasting `{id, name}` for connected users)

## Method

Real-time transport runs over WebSockets through Laravel Reverb (subscribed from the browser via Laravel Echo). Channel authorization in `backend/routes/channels.php` runs under the `auth:sanctum` guard:

- `App.Models.User.{userId}` authorizes only when `(int) $user->id === (int) $userId`.
- `commons.channel.{channelId}` checks `ChannelPolicy::view` for the target channel (allowing any signed-in user for public channels and listed members only for private or direct-message channels).
- `commons.online` authorizes any authenticated user and returns `['id' => $user->id, 'name' => $user->name]` to the presence roster.

Typing indicators use client-to-client whispers on `commons.channel.{channelId}` rather than database writes.

### In-app notification generation (`MessageNotifier`)

`MessageNotifier` creates `commons_notifications` rows and broadcasts `NotificationSent` (catching `BroadcastException` so saved rows still load by polling if Reverb is unavailable). Each person receives at most one notification per message, assigned to the most specific applicable type:

```text
Message posted (MessageNotifier::messagePosted):
  Base pass over channel members:
    - If channel.type = 'dm'                    -> reason = 'dm'
    - Else if member.notification_preference = 'all' -> reason = 'channel_message'
  Override 1 (mentions parsed from @[id:name] for active users who can read the channel):
    - Sets reason = 'mention'
  Override 2 (parent message author on a reply):
    - Sets reason = 'thread_reply'

Delivery filter (applied to every candidate recipient):
  Skip if recipient_id = author.id OR member.notification_preference = 'none'.
```

On review events, `MessageNotifier::reviewRequested` sends `'review_assigned'` to `reviewer_id` (when specified), and `MessageNotifier::reviewResolved` sends `'review_resolved'` to `requested_by`. Both review notifications check that the recipient is not the actor, can read the channel (public channel or channel member), and has not set `notification_preference = 'none'`. Mention tokens `@[id:name]` are rendered as `@name` in notification body previews (140 characters max).

Notification retrieval (`GET /api/commons/notifications`) returns up to 50 recent notifications for the authenticated user, and `GET /api/commons/notifications/unread-count` counts rows where `read_at` is null. Marking notifications read (`POST /api/commons/notifications/mark-read`) accepts an optional `ids` array: omitting `ids` (null) marks all unread notifications read for the caller, passing a non-empty array marks only those matching IDs owned by the caller, and passing an empty array `[]` marks none. Per-channel unread counts (`MemberController::unreadCounts`) count non-deleted messages after `last_read_at` authored by other users (`user_id != $user->id`), so your own messages do not appear unread.

Account-level preferences are stored via `UserSettingsController::updateNotificationPreferences` (alongside profile updates and avatar uploads, which allow `jpg`, `jpeg`, `png`, and `webp` files up to 5 MB and 8,192 by 8,192 pixels).

## Interpretation

The `Online` count reflects active WebSocket subscriptions to the `commons.online` presence channel, not merely users with a valid login token. A user who is signed in on a page outside Commons or whose WebSocket connection dropped will not appear in `Online`. Clearing a channel's unread counter updates `last_read_at` on `commons_channel_members` independently of clearing rows in `commons_notifications`.

## Limits

- Notification listings return at most 50 rows with no pagination cursor for older notifications.
- Account-level `notification_email`, `notification_sms`, category flags, and `daily_digest_mode` are persisted in `app.users`, while outbound email and SMS delivery channels are disabled in the synthetic beta environment.
- If the Laravel Reverb WebSocket server is unavailable, presence (`Online`), typing indicators, and push updates pause until reconnected; reloading or polling REST endpoints still fetches persisted messages and notifications.

## Access and audit

Broadcast channel authorization requires `auth:sanctum`. Commons notification endpoints sit under `/api/commons/*` with `auth:sanctum`, `RequireAssignedAccount`, and `audit.phi:commons`. Account profile, avatar, and notification preference endpoints sit under `/api/user/*` with `auth:sanctum` and `RequireAssignedAccount`, and avatar uploads are additionally rate-limited to 10 requests per minute (`throttle:10,1`). Every notification read and mark-read query filters strictly by `user_id = auth()->id()`, preventing cross-user notification access.

Related pages: [Commons channels and threads](/handbook/commons-channels-and-threads), [Direct messages](/handbook/direct-messages), [Accounts and sign-in](/handbook/accounts-and-sign-in).

## Implementation sources

- `backend/app/Services/Commons/MessageNotifier.php` (`MessageNotifier`, `messagePosted`, `reviewRequested`, `reviewResolved`, `mentioned`, `send`)
- `backend/app/Http/Controllers/Commons/MessageController.php` (`MessageController::store`)
- `backend/app/Http/Controllers/Commons/ReviewRequestController.php` (`ReviewRequestController::store`, `ReviewRequestController::resolve`)
- `backend/app/Http/Controllers/Commons/NotificationController.php` (`NotificationController`)
- `backend/app/Http/Controllers/Commons/MemberController.php` (`MemberController::updatePreference`, `MemberController::markRead`, `MemberController::unreadCounts`)
- `backend/app/Http/Controllers/UserSettingsController.php` (`UserSettingsController`)
- `backend/routes/channels.php` (Reverb channel authorization)
- `backend/routes/api.php` (Commons notification and user settings routes)
- `frontend/src/features/commons/components/sidebar/OnlineUsers.tsx` (`OnlineUsers`)
- `frontend/src/features/commons/components/sidebar/NotificationBell.tsx` (`NotificationBell`)
- `frontend/src/features/commons/components/rightpanel/ChannelSettings.tsx` (`ChannelSettings`)
- `frontend/src/features/settings/components/NotificationSettings.tsx` (`NotificationSettings`)
- `frontend/src/features/commons/hooks/usePresence.ts` (`usePresence`)
- `frontend/src/features/commons/hooks/useEcho.ts` (`useChannelSubscription`)
- `frontend/src/features/commons/hooks/useTypingIndicator.ts` (`useTypingIndicator`)
