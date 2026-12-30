<?php

namespace App\Policies;

use App\Models\Event;
use App\Models\User;

/** Everyone reads the shared calendar; an entry is changed by whoever added it, or by an administrator. */
class EventPolicy
{
    public function manage(User $user, Event $event): bool
    {
        return $event->created_by === $user->id
            || $user->hasAnyRole(['admin', 'super-admin']);
    }
}
