<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\UserAuditLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\Rules\Password;
use Spatie\Permission\Models\Role;

class UserController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        // Subquery: most recent audit event timestamp for each user (= true "last active")
        $lastActiveSubquery = UserAuditLog::select('occurred_at')
            ->whereColumn('user_id', 'users.id')
            ->orderByDesc('occurred_at')
            ->limit(1);

        $allowedSorts = ['name', 'email', 'last_active_at', 'created_at'];
        $sortBy = in_array($request->sort_by, $allowedSorts) ? $request->sort_by : 'created_at';
        $sortDir = $request->sort_dir === 'asc' ? 'asc' : 'desc';

        $query = User::with('roles')
            ->addSelect(['users.*', 'last_active_at' => $lastActiveSubquery])
            ->withCasts(['last_active_at' => 'datetime'])
            ->when($request->search, fn ($q, $s) => $q->where(fn ($names) => $names
                ->where('users.name', 'ilike', "%{$s}%")->orWhere('users.email', 'ilike', "%{$s}%")))
            ->when($request->role, fn ($q, $r) => $q->role($r))
            ->orderBy($sortBy, $sortDir);

        return response()->json(
            $query->paginate(max(1, min(100, $request->integer('per_page', 25))))->through(fn ($user) => $this->formatUser($user))
        );
    }

    public function show(User $user): JsonResponse
    {
        $user->load('roles.permissions');

        return response()->json([
            'data' => [
                ...$user->toArray(),
                'all_permissions' => $user->getAllPermissions()->pluck('name'),
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|unique:users',
            'send_temp_password' => 'boolean',
            'password' => ['required_if:send_temp_password,false', 'nullable', Password::min(8)->mixedCase()->numbers()],
            'roles' => 'array',
            'roles.*' => 'string|exists:roles,name',
        ]);

        $this->authorizeAccountChange($request, null, $validated['roles'] ?? []);
        $sendTemp = $validated['send_temp_password'] ?? true;
        if ($sendTemp && config('beta.synthetic')) {
            return response()->json(['message' => 'Email is disabled in the synthetic beta. Assign an initial password for this test account.'], 422);
        }
        $plainPassword = $sendTemp
            ? $this->generateTempPassword()
            : $validated['password'];

        $user = User::create([
            'name' => $validated['name'],
            'email' => strtolower($validated['email']),
            'password' => Hash::make($plainPassword),
            'must_change_password' => $sendTemp || config('beta.synthetic'),
        ]);

        if (! empty($validated['roles'])) {
            $user->syncRoles($validated['roles']);
        }

        if ($sendTemp) {
            // Send temp password via Resend API
            try {
                Http::withHeaders([
                    'Authorization' => 'Bearer '.(config('services.resend.api_key') ?: config('services.resend.key')),
                    'Content-Type' => 'application/json',
                ])->post('https://api.resend.com/emails', [
                    'from' => 'Aurora <noreply@acumenus.net>',
                    'to' => [$user->email],
                    'subject' => 'Your Aurora Account',
                    'html' => "<p>Hello {$user->name},</p><p>Your temporary password is: <strong>{$plainPassword}</strong></p><p>You will be required to change it on first login.</p>",
                ]);
            } catch (\Throwable $e) {
                logger()->warning('Failed to send temp password email', [
                    'user_id' => $user->id,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        return response()->json($this->formatUser($user->load('roles')), 201);
    }

    /** Format a User for API responses -- roles as string names, not full objects. */
    private function formatUser(User $user): array
    {
        $lastActive = $user->last_active_at ?? $user->last_login_at ?? null;

        return [
            ...$user->toArray(),
            'roles' => $user->getRoleNames(),
            'last_active_at' => $lastActive?->toIso8601String(),
            'is_active' => $user->is_active,
        ];
    }

    private function generateTempPassword(int $length = 12): string
    {
        $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
        $result = '';
        $max = strlen($chars) - 1;

        for ($i = 0; $i < $length; $i++) {
            $result .= $chars[random_int(0, $max)];
        }

        return $result;
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'email' => "sometimes|email|unique:users,email,{$user->id}",
            'password' => ['sometimes', Password::min(8)->mixedCase()->numbers()],
            'roles' => 'sometimes|array',
            'roles.*' => 'string|exists:roles,name',
        ]);

        $this->authorizeAccountChange($request, $user, $validated['roles'] ?? []);
        if (isset($validated['password'])) {
            $validated['password'] = Hash::make($validated['password']);
            if (config('beta.synthetic') && ! $user->isSuperuser()) {
                $validated['must_change_password'] = true;
            }
        }

        if (array_key_exists('roles', $validated)) {
            // Prevent removing super-admin from the last super-admin account.
            if ($user->hasRole('super-admin') && ! in_array('super-admin', $validated['roles'])) {
                $remaining = User::role('super-admin')->where('id', '!=', $user->id)->count();
                if ($remaining === 0) {
                    return response()->json(['message' => 'Cannot remove super-admin from the only super-admin account.'], 422);
                }
            }

            $user->syncRoles($validated['roles']);
        }

        $user->update(array_diff_key($validated, ['roles' => null]));
        if (isset($validated['password']) && config('beta.synthetic')) {
            $user->tokens()->delete();
        }

        return response()->json($this->formatUser($user->load('roles')));
    }

    private function authorizeAccountChange(Request $request, ?User $target, array $roles = []): void
    {
        if (! $request->user()->hasRole('super-admin')
            && ($target?->hasRole('super-admin') || in_array('super-admin', $roles, true))) {
            abort(403, 'Only a super-admin can manage super-admin accounts.');
        }
    }

    /**
     * Switch an account on or off. An inactive account keeps its records but
     * cannot sign in, and its open sessions end at once.
     */
    public function setActive(Request $request, User $user): JsonResponse
    {
        $validated = $request->validate(['is_active' => 'required|boolean']);
        $active = (bool) $validated['is_active'];

        $this->authorizeAccountChange($request, $user);
        if (! $active && ($user->isSuperuser() || $user->id === $request->user()->id)) {
            return response()->json(['message' => $user->isSuperuser()
                ? 'The superuser account must stay active.'
                : 'You cannot deactivate your own account.'], 422);
        }
        if (! $active && $user->hasRole('super-admin')
            && User::role('super-admin')->where('id', '!=', $user->id)->where('is_active', true)->doesntExist()) {
            return response()->json(['message' => 'Cannot deactivate the only active super-admin account.'], 422);
        }

        DB::transaction(function () use ($request, $user, $active) {
            $user->update(['is_active' => $active]);
            if (! $active) {
                $user->tokens()->delete();
            }
            UserAuditLog::create([
                'user_id' => $request->user()->id,
                'action' => $active ? 'account_activated' : 'account_deactivated',
                'feature' => 'admin.users',
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
                'metadata' => ['target_user_id' => $user->id],
            ]);
        });

        return response()->json($this->formatUser($user->load('roles')));
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        $this->authorizeAccountChange($request, $user);
        // Prevent deleting the last super-admin.
        if ($user->hasRole('super-admin')) {
            $remaining = User::role('super-admin')->where('id', '!=', $user->id)->count();
            if ($remaining === 0) {
                return response()->json(['message' => 'Cannot delete the only super-admin account.'], 422);
            }
        }

        $user->tokens()->delete();
        $user->delete();

        return response()->json(null, 204);
    }

    /** Replace all roles on a user. */
    public function syncRoles(Request $request, User $user): JsonResponse
    {
        $validated = $request->validate([
            'roles' => 'required|array',
            'roles.*' => 'string|exists:roles,name',
        ]);

        $this->authorizeAccountChange($request, $user, $validated['roles']);
        if ($user->hasRole('super-admin') && ! in_array('super-admin', $validated['roles'])) {
            $remaining = User::role('super-admin')->where('id', '!=', $user->id)->count();
            if ($remaining === 0) {
                return response()->json(['message' => 'Cannot remove super-admin from the only super-admin account.'], 422);
            }
        }

        $user->syncRoles($validated['roles']);

        return response()->json($this->formatUser($user->load('roles')));
    }

    /** List all available roles (for populating role dropdowns). */
    public function roles(): JsonResponse
    {
        return response()->json(
            Role::with('permissions')->orderBy('name')->get()
        );
    }
}
