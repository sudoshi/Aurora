<?php

namespace App\Policies;

use App\Models\Session;
use App\Models\User;

/**
 * Sessions are visible to every authenticated clinical user (decision D1), but
 * running one is reserved to its creator or an admin.
 *
 * Participant roles are deliberately NOT consulted: POST /sessions/{id}/join
 * lets any user pick their own role, so "moderator" is a label, not a grant.
 */
class SessionPolicy
{
    public function manage(User $user, Session $session): bool
    {
        return $session->created_by === $user->id
            || $user->hasAnyRole(['admin', 'super-admin']);
    }
}
