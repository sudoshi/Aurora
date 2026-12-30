<?php

namespace App\Models\Concerns;

use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

/**
 * A saved definition is private to its author until it is shared. Sharing lets
 * others read it; only the author or an administrator may change it.
 */
trait SharedByAuthor
{
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        return $user->hasAnyRole(['admin', 'super-admin']) ? $query : $query->where(
            fn (Builder $q) => $q->where('created_by', $user->id)->orWhere('is_shared', true)
        );
    }

    public function isEditableBy(User $user): bool
    {
        return (int) $this->created_by === $user->id || $user->hasAnyRole(['admin', 'super-admin']);
    }
}
