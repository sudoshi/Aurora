<?php

namespace App\Services\Commons;

use App\Events\Commons\NotificationSent;
use App\Models\Commons\Channel;
use App\Models\Commons\ChannelMember;
use App\Models\Commons\Message;
use App\Models\Commons\Notification;
use App\Models\Commons\ReviewRequest;
use App\Models\User;
use Illuminate\Broadcasting\BroadcastException;
use Illuminate\Support\Str;

/**
 * Decides who hears about Commons activity. Each person's channel preference is
 * final: "none" silences the channel, "mentions" covers replies, mentions, direct
 * messages and reviews, and "all" adds every other message. A person hears about
 * one message once, for the most specific reason.
 */
final class MessageNotifier
{
    private const TITLES = [
        'thread_reply' => 'New reply to your message',
        'mention' => ':name mentioned you',
        'dm' => 'New message from :name',
        'channel_message' => ':name wrote in #:channel',
    ];

    public function messagePosted(Message $message, Channel $channel, ?Message $parent, User $author): void
    {
        $members = ChannelMember::where('channel_id', $channel->id)->pluck('notification_preference', 'user_id');

        $reasons = [];
        foreach ($members as $userId => $preference) {
            if ($channel->type === 'dm') {
                $reasons[$userId] = 'dm';
            } elseif ($preference === 'all') {
                $reasons[$userId] = 'channel_message';
            }
        }
        foreach ($this->mentioned($message->body, $channel, $members->keys()->all()) as $userId) {
            $reasons[$userId] = 'mention';
        }
        if ($parent !== null) {
            $reasons[$parent->user_id] = 'thread_reply';
        }

        foreach ($reasons as $userId => $type) {
            if ((int) $userId === (int) $author->id || $members->get($userId) === 'none') {
                continue;
            }
            $title = strtr(self::TITLES[$type], [':name' => $author->name, ':channel' => $channel->slug]);
            $this->send((int) $userId, $type, $title, $message->body, $channel, $message->id, $author);
        }
    }

    public function reviewRequested(ReviewRequest $review, Channel $channel, Message $message, User $author): void
    {
        if ($review->reviewer_id !== null) {
            $this->aboutReview((int) $review->reviewer_id, 'review_assigned', "{$author->name} asked for your review", $message->body, $channel, $message->id, $author);
        }
    }

    public function reviewResolved(ReviewRequest $review, Channel $channel, User $author): void
    {
        $outcome = $review->status === 'approved' ? 'approved' : 'asked for changes to';
        $this->aboutReview((int) $review->requested_by, 'review_resolved', "{$author->name} {$outcome} your message", (string) $review->comment, $channel, $review->message_id, $author);
    }

    private function aboutReview(int $userId, string $type, string $title, string $body, Channel $channel, int $messageId, User $author): void
    {
        $preference = ChannelMember::where('channel_id', $channel->id)->where('user_id', $userId)->value('notification_preference');
        $canRead = $channel->isPublic() || $preference !== null;
        if ($userId !== (int) $author->id && $canRead && $preference !== 'none') {
            $this->send($userId, $type, $title, $body, $channel, $messageId, $author);
        }
    }

    /**
     * People named as @[id:name] who may read the channel. The ids come from the
     * message text, so anyone who cannot open the channel is dropped.
     *
     * @param  array<int, int>  $memberIds
     * @return array<int, int>
     */
    private function mentioned(string $body, Channel $channel, array $memberIds): array
    {
        preg_match_all('/@\[(\d{1,18}):[^\]]+\]/', $body, $matches);
        if ($matches[1] === []) {
            return [];
        }

        return User::whereIn('id', array_unique(array_map('intval', $matches[1])))
            ->where('is_active', true)
            ->when(! $channel->isPublic(), fn ($query) => $query->whereIn('id', $memberIds))
            ->pluck('id')->all();
    }

    private function send(int $userId, string $type, string $title, string $body, Channel $channel, int $messageId, User $author): void
    {
        $plain = (string) preg_replace('/@\[\d+:([^\]]+)\]/', '@$1', $body);
        $notification = Notification::create([
            'user_id' => $userId,
            'type' => $type,
            'title' => Str::limit($title, 250),
            'body' => Str::limit($plain, 140),
            'channel_id' => $channel->id,
            'message_id' => $messageId,
            'actor_id' => $author->id,
        ]);

        try {
            broadcast(new NotificationSent($notification));
        } catch (BroadcastException) {
            // The row is saved, and the bell also loads it by polling.
            logger()->warning('Commons notification saved but live delivery is unavailable.');
        }
    }
}
