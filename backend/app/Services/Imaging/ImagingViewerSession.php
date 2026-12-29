<?php

namespace App\Services\Imaging;

use App\Models\User;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Carries the signed-in user's identity to image requests.
 *
 * OHIF fetches images itself and cannot attach the app's bearer token, so the
 * token is exchanged for an encrypted cookie. The cookie refers to the token it
 * came from, which means logout and password changes end viewer access too.
 */
class ImagingViewerSession
{
    private const PURPOSE = 'imaging-viewer';

    public function issue(User $user, PersonalAccessToken $token): string
    {
        return Crypt::encryptString(json_encode([
            'purpose' => self::PURPOSE,
            'user' => $user->id,
            'token' => $token->getKey(),
            'expires' => now()->addMinutes(config('imaging_viewer.session_minutes'))->timestamp,
        ], JSON_THROW_ON_ERROR));
    }

    public function resolve(?string $cookie): ?User
    {
        if ($cookie === null || $cookie === '') {
            return null;
        }

        try {
            $claims = json_decode(Crypt::decryptString($cookie), true);
        } catch (DecryptException) {
            return null;
        }

        if (! is_array($claims)
            || ($claims['purpose'] ?? null) !== self::PURPOSE
            || ($claims['expires'] ?? 0) <= now()->timestamp) {
            return null;
        }

        $token = PersonalAccessToken::find($claims['token'] ?? null);
        $user = $token?->tokenable;

        if (! $user instanceof User
            || $user->id !== ($claims['user'] ?? null)
            || ! $user->is_active
            || $token->expires_at?->isPast()) {
            return null;
        }

        return $user;
    }
}
