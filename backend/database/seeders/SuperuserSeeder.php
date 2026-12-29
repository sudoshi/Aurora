<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;
use RuntimeException;
use Spatie\Permission\Models\Role;

class SuperuserSeeder extends Seeder
{
    /**
     * The roles to seed for Aurora V2.
     */
    private const ROLES = [
        'super-admin',
        'admin',
        'department_head',
        'attending',
        'fellow',
        'resident',
        'nurse_coordinator',
        'data_analyst',
        'observer',
    ];

    /**
     * Seed roles and the superuser account.
     */
    public function run(): void
    {
        // Create all roles (idempotent via firstOrCreate)
        foreach (self::ROLES as $roleName) {
            $role = Role::firstOrCreate(
                ['name' => $roleName, 'guard_name' => 'sanctum'],
            );
            if ($role->wasRecentlyCreated) {
                FingerprintPermissionSeeder::grantDefaults($role);
            }
        }

        // Re-seeding roles must never reset an existing administrator.
        $superuser = User::where('email', 'admin@acumenus.net')->first();
        if ($superuser === null) {
            $password = config('beta.admin_password');
            if (app()->environment('testing') && ! $password) {
                $password = Str::random(40);
            }
            if (! is_string($password) || strlen($password) < 16) {
                throw new RuntimeException('Supply AURORA_INITIAL_ADMIN_PASSWORD (16+ characters) for initial setup.');
            }
            $superuser = User::create([
                'name' => 'Aurora Admin',
                'email' => 'admin@acumenus.net',
                'password' => $password,
                'must_change_password' => false,
                'is_active' => true,
            ]);
        }

        // Assign all roles to superuser
        $superuser->syncRoles(self::ROLES);
    }
}
