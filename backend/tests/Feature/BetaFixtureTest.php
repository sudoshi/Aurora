<?php

use App\Models\Commons\Channel;
use App\Models\Commons\ChannelMember;
use App\Models\User;
use Database\Seeders\BetaTestSeeder;
use Database\Seeders\CommonsChannelSeeder;
use Database\Seeders\SuperuserSeeder;
use Illuminate\Support\Str;

it('keeps the reviewer opt-in and never resets passwords on repeated demo setup', function () {
    config(['beta.admin_password' => Str::random(32), 'beta.reviewer_password' => Str::random(32)]);
    $this->seed([SuperuserSeeder::class, CommonsChannelSeeder::class]);
    config(['beta.synthetic' => false]);
    expect(fn () => app(BetaTestSeeder::class)->run())->toThrow(RuntimeException::class);
    config(['beta.synthetic' => true]);
    $this->seed(BetaTestSeeder::class);
    $hashes = User::orderBy('id')->pluck('password');
    config(['beta.admin_password' => Str::random(32), 'beta.reviewer_password' => Str::random(32)]);
    $this->seed([SuperuserSeeder::class, CommonsChannelSeeder::class, BetaTestSeeder::class]);
    expect(User::orderBy('id')->pluck('password')->all())->toBe($hashes->all());
    $reviewer = User::where('email', 'reviewer@aurora.example')->firstOrFail();
    $channel = Channel::where('slug', 'general')->firstOrFail();
    expect($reviewer->isSuperuser())->toBeFalse()
        ->and($reviewer->getRoleNames()->all())->toBe(['attending'])
        ->and(ChannelMember::where('channel_id', $channel->id)->count())->toBe(2);
});
