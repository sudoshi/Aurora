<?php

return [
    // Initial values for a NEW installation only. Never reset a provisioned
    // account by re-running a seeder. These need not be present at runtime.
    'admin_password' => env('AURORA_INITIAL_ADMIN_PASSWORD'),
    'synthetic' => env('AURORA_SYNTHETIC_BETA', false),
    // True when the synthetic beta has a model connected. Other sites ignore it.
    'ai_connected' => (bool) env('AURORA_AI_CONNECTED', false),
    // True when the synthetic beta may download ClinVar from NCBI. Other sites ignore it.
    'clinvar_connected' => (bool) env('AURORA_CLINVAR_CONNECTED', false),
    // Requests a signed-in account may make in one minute.
    'api_rate_limit' => max(1, (int) env('AURORA_API_RATE_LIMIT', 300)),
    'reviewer_password' => env('AURORA_REVIEWER_PASSWORD'),
];
