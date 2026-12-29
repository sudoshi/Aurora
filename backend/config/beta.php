<?php

return [
    // Initial values for a NEW installation only. Never reset a provisioned
    // account by re-running a seeder. These need not be present at runtime.
    'admin_password' => env('AURORA_INITIAL_ADMIN_PASSWORD'),
    'synthetic' => env('AURORA_SYNTHETIC_BETA', false),
    'reviewer_password' => env('AURORA_REVIEWER_PASSWORD'),
];
