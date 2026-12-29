<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Spatie\Permission\Models\Role;

final class FingerprintPermissionSeeder extends Seeder
{
    /** The matrix from 2026_03_25_200002, for roles first created after migration. */
    public static function grantDefaults(Role $role): void
    {
        $read = ['fingerprint.search', 'fingerprint.view'];
        $clinical = [...$read, 'fingerprint.encode', 'fingerprint.assess'];
        $permissions = match ($role->name) {
            'admin', 'super-admin' => [...$clinical, 'fingerprint.admin'],
            'attending', 'fellow', 'resident' => $clinical,
            'department_head', 'nurse_coordinator', 'data_analyst' => $read,
            default => [],
        };
        if ($permissions !== []) {
            $role->givePermissionTo($permissions);
        }
    }

    /** Explicit repair for earlier isolated beta fixtures. Never run on startup. */
    public function run(): void
    {
        if (! config('beta.synthetic') || ! preg_match('/_(?:e2e|beta|test)$/', DB::connection()->getDatabaseName())) {
            throw new RuntimeException('Fingerprint permission repair is for synthetic fixtures only.');
        }

        DB::transaction(function () {
            foreach (Role::where('guard_name', 'sanctum')->get() as $role) {
                self::grantDefaults($role);
            }
        });
    }
}
