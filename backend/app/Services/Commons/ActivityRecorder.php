<?php

namespace App\Services\Commons;

use App\Models\Commons\Activity;
use App\Models\Commons\Announcement;
use App\Models\Commons\PinnedMessage;
use App\Models\Commons\ReviewRequest;
use App\Models\Commons\WikiArticle;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Writes the Commons activity feed. Each entry carries the channel of its
 * source, because the feed hides entries of channels the reader cannot open.
 */
class ActivityRecorder
{
    private const TITLE_MAX = 255;

    public static function register(): void
    {
        $record = fn (Model $model) => app(self::class)->record($model);

        PinnedMessage::created($record);
        ReviewRequest::created($record);
        ReviewRequest::updated(fn (ReviewRequest $review) => $review->wasChanged('status') ? $record($review) : null);
        Announcement::created($record);
        WikiArticle::created($record);
        WikiArticle::updated(fn (WikiArticle $article) => $article->wasChanged(['title', 'body']) ? $record($article) : null);
    }

    public function record(Model $model): void
    {
        $entry = $this->describe($model);
        try {
            // A savepoint: a failed feed entry must not poison the caller's transaction.
            DB::transaction(fn () => Activity::create([
                ...$entry,
                'title' => Str::limit($entry['title'], self::TITLE_MAX - 3),
                'referenceable_type' => Str::snake(class_basename($model)),
                'referenceable_id' => $model->getKey(),
            ]));
        } catch (Throwable $e) {
            report($e);
        }
    }

    /** @return array{channel_id: ?int, user_id: ?int, event_type: string, title: string} */
    private function describe(Model $model): array
    {
        return match (true) {
            $model instanceof PinnedMessage => $this->entry($model->channel_id, $model->pinned_by, 'message_pinned', 'Pinned a message'),
            $model instanceof ReviewRequest => match ($model->status) {
                'approved' => $this->entry($model->channel_id, $model->reviewer_id, 'review_resolved', 'Approved a review'),
                'changes_requested' => $this->entry($model->channel_id, $model->reviewer_id, 'review_resolved', 'Asked for changes in a review'),
                default => $this->entry($model->channel_id, $model->requested_by, 'review_requested', 'Asked for a review'),
            },
            $model instanceof Announcement => $this->entry($model->channel_id, $model->user_id, 'announcement_posted', "Posted the announcement \"{$model->title}\""),
            $model instanceof WikiArticle => $model->wasRecentlyCreated
                ? $this->entry(null, $model->created_by, 'article_created', "Wrote the article \"{$model->title}\"")
                : $this->entry(null, $model->last_edited_by, 'article_edited', "Edited the article \"{$model->title}\""),
        };
    }

    /** @return array{channel_id: ?int, user_id: ?int, event_type: string, title: string} */
    private function entry(?int $channelId, ?int $userId, string $type, string $title): array
    {
        return ['channel_id' => $channelId, 'user_id' => $userId, 'event_type' => $type, 'title' => $title];
    }
}
