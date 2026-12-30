<?php

namespace Database\Seeders;

use App\Models\Commons\Channel;
use App\Models\Commons\ChannelMember;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Supplement a fresh demo installation with a second, non-admin reviewer.
 * This is deliberately separate from DatabaseSeeder and from user sign-up.
 */
class BetaTestSeeder extends Seeder
{
    public function run(): void
    {
        $database = DB::connection()->getDatabaseName();
        if (! config('beta.synthetic') || ! preg_match('/_(?:e2e|beta|test)$/', $database)) {
            throw new RuntimeException('The reviewer fixture requires an isolated synthetic database.');
        }
        $password = config('beta.reviewer_password');
        if (! is_string($password) || strlen($password) < 16 || $password === config('beta.admin_password')) {
            throw new RuntimeException('Supply a distinct AURORA_REVIEWER_PASSWORD of at least 16 characters.');
        }

        DB::transaction(function () use ($password) {
            $general = Channel::where('slug', 'general')->firstOrFail();
            $reviewer = User::firstOrCreate(
                ['email' => 'reviewer@aurora.example'],
                [
                    'name' => 'Aurora Reviewer',
                    'password' => $password,
                    'is_active' => true,
                    'must_change_password' => false,
                ]
            );
            if ($reviewer->wasRecentlyCreated) {
                $reviewer->syncRoles(['attending']);
            }
            ChannelMember::firstOrCreate(
                ['channel_id' => $general->id, 'user_id' => $reviewer->id],
                ['role' => 'member', 'joined_at' => now()]
            );
            // Only the complete first-install path has a demo roster. Keep the
            // standalone reviewer fixture usable in an empty test database.
            if ($reviewer->wasRecentlyCreated && DB::table('clinical.patients')->exists()) {
                $this->call(SyntheticCohortSeeder::class);
            }
        });
    }
}
