<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\AuthService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class UserSettingsController extends Controller
{
    private const DEFAULTS = [
        'notification_email' => false,
        'notification_sms' => false,
        'notification_preferences' => [
            'analysis_completed' => true,
            'analysis_failed' => true,
            'case_reviewed' => true,
            'study_completed' => true,
            'daily_digest' => true,
            'daily_digest_mode' => 'always',
        ],
    ];

    public function updateProfile(Request $request, AuthService $auth): JsonResponse
    {
        $fields = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'phone_number' => ['sometimes', 'nullable', 'string', 'max:40'],
            'job_title' => ['sometimes', 'nullable', 'string', 'max:255'],
            'department' => ['sometimes', 'nullable', 'string', 'max:255'],
            'organization' => ['sometimes', 'nullable', 'string', 'max:255'],
            'bio' => ['sometimes', 'nullable', 'string', 'max:2000'],
        ]);

        $user = $request->user();
        foreach ($fields as $field => $value) {
            $user->setAttribute($field === 'phone_number' ? 'phone' : $field, $value);
        }
        $user->saveOrFail();

        return response()->json(['message' => 'Profile saved.', 'user' => $auth->formatUser($user)]);
    }

    public function uploadAvatar(Request $request): JsonResponse
    {
        $request->validate([
            'avatar' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120', 'dimensions:max_width=8192,max_height=8192'],
        ]);
        $user = $request->user();
        $path = $request->file('avatar')->store("avatars/{$user->id}", 'public');
        abort_if($path === false, 503, 'Unable to store the photo.');
        $this->changeAvatar($user, $path);

        return response()->json(['message' => 'Photo updated.', 'avatar' => $path]);
    }

    public function removeAvatar(Request $request): JsonResponse
    {
        $this->changeAvatar($request->user(), null);

        return response()->json(['message' => 'Photo removed.']);
    }

    private function changeAvatar(User $user, ?string $path): void
    {
        $previous = $user->avatar;
        $user->avatar = $path;
        try {
            $user->saveOrFail();
        } catch (\Throwable $error) {
            if ($path !== null) {
                Storage::disk('public')->delete($path);
            }
            throw $error;
        }
        if ($previous && dirname($previous) === "avatars/{$user->id}" && $previous !== $path) {
            Storage::disk('public')->delete($previous);
        }
    }

    public function preferences(Request $request): JsonResponse
    {
        $user = $request->user();
        $stored = json_decode($user->notification_settings ?? '{}', true, flags: JSON_THROW_ON_ERROR);

        return response()->json(array_replace_recursive(self::DEFAULTS, $stored, ['phone_number' => $user->phone]));
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $fields = $request->validate([
            'notification_email' => ['required', 'boolean'],
            'notification_sms' => ['required', 'boolean'],
            'phone_number' => ['required_if:notification_sms,true', 'nullable', 'string', 'max:40'],
            'notification_preferences' => ['required', 'array:analysis_completed,analysis_failed,case_reviewed,study_completed,daily_digest,daily_digest_mode'],
            'notification_preferences.analysis_completed' => ['required', 'boolean'],
            'notification_preferences.analysis_failed' => ['required', 'boolean'],
            'notification_preferences.case_reviewed' => ['required', 'boolean'],
            'notification_preferences.study_completed' => ['required', 'boolean'],
            'notification_preferences.daily_digest' => ['required', 'boolean'],
            'notification_preferences.daily_digest_mode' => ['required', 'in:always,alerts_only'],
        ]);

        $user = $request->user();
        if (array_key_exists('phone_number', $fields)) {
            $user->phone = $fields['phone_number'];
            unset($fields['phone_number']);
        }
        $user->notification_settings = json_encode($fields, JSON_THROW_ON_ERROR);
        $user->saveOrFail();

        return $this->preferences($request);
    }
}
