<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'token' => env('POSTMARK_TOKEN'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'resend' => [
        'key' => env('RESEND_KEY'),
        'api_key' => env('RESEND_API_KEY'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'ai' => [
        'token' => env('AI_SERVICE_TOKEN'),
        'base_url' => env('AI_SERVICE_URL', 'http://localhost:8100'),
        'context_days' => (int) env('ABBY_CONTEXT_DAYS', 30),
    ],

    // Prometheus /metrics scrape token (W3-T05). When set, the /metrics endpoint
    // requires an Authorization bearer token. A blank token disables scraping.
    'metrics' => [
        'token' => env('METRICS_TOKEN'),
        'enabled' => (bool) env('REQUEST_METRICS_ENABLED', false),
    ],

    'orthanc' => [
        'base_url' => env('ORTHANC_URL', 'http://host.docker.internal:8042'),
        'user' => env('ORTHANC_USER'),
        'password' => env('ORTHANC_PASS', env('ORTHANC_PASSWORD')),
    ],

    'federation' => [
        'url' => env('FEDERATION_URL', 'http://host.docker.internal:8200'),
    ],

    'imaging' => [
        'local_import_roots' => array_values(array_filter(array_map(
            'trim',
            explode(',', (string) env('IMAGING_LOCAL_IMPORT_ROOTS', ''))
        ))),
        'local_import_command' => env('IMAGING_LOCAL_IMPORT_COMMAND'),
    ],

    'oncokb' => [
        'token' => env('ONCOKB_API_TOKEN'),
    ],

    'clingen_ar' => [
        'base' => env('CLINGEN_AR_BASE', 'https://reg.clinicalgenome.org'),
        'login' => env('CLINGEN_AR_LOGIN'),
        'password' => env('CLINGEN_AR_PASSWORD'),
    ],

    'anyvar' => [
        'url' => env('ANYVAR_URL'),
    ],

    'mme' => [
        'enabled' => filter_var(env('MME_ENABLED', false), FILTER_VALIDATE_BOOL),
        'contact' => [
            'name' => env('MME_CONTACT_NAME', 'Aurora MDT'),
            'href' => env('MME_CONTACT_HREF', 'mailto:mdt@example.org'),
            'institution' => env('MME_CONTACT_INSTITUTION', 'Aurora'),
        ],
        'disclaimer' => env('MME_DISCLAIMER'),
    ],

    'beacon' => [
        'enabled' => filter_var(env('BEACON_ENABLED', false), FILTER_VALIDATE_BOOL),
        'id' => env('BEACON_ID', 'org.aurora.beacon'),
        'name' => env('BEACON_NAME', 'Aurora Beacon'),
        'org_id' => env('BEACON_ORG_ID', 'org.aurora'),
        'org_name' => env('BEACON_ORG_NAME', 'Aurora'),
        'welcome_url' => env('BEACON_WELCOME_URL', 'https://aurora.example.org'),
        'default_granularity' => env('BEACON_DEFAULT_GRANULARITY', 'boolean'),
        // k-anonymity: cohorts smaller than this are not disclosed (existence or
        // count) on the public Beacon — external de-identified surface (D2).
        'k_anonymity' => (int) env('BEACON_K_ANONYMITY', 5),
    ],

    'clinvar' => [
        // A site can give the import its own worker, so the long run holds up nothing else.
        'queue' => env('CLINVAR_QUEUE', 'genomics'),
    ],

    'clingen_gdv' => [
        'csv_url' => env('CLINGEN_GDV_CSV_URL', 'https://search.clinicalgenome.org/kb/gene-validity/download'),
    ],

    // Freshness windows (in days) for admin sync-freshness health checks
    // (SystemHealthController). A sync source is reported `healthy` when its
    // latest sync timestamp is within the window, `degraded` (stale) when
    // older, and `unknown` when no sync has ever run. Override via env.
    'sync_freshness' => [
        'oncokb_days' => (int) env('SYNC_FRESHNESS_ONCOKB_DAYS', 30),
        'clinvar_days' => (int) env('SYNC_FRESHNESS_CLINVAR_DAYS', 30),
        'clingen_days' => (int) env('SYNC_FRESHNESS_CLINGEN_DAYS', 35),
        'dicom_days' => (int) env('SYNC_FRESHNESS_DICOM_DAYS', 7),
    ],

    'oidc' => [
        'enabled' => filter_var(env('OIDC_ENABLED', false), FILTER_VALIDATE_BOOL),
        'discovery_url' => env('OIDC_DISCOVERY_URL', 'https://auth.acumenus.net/application/o/aurora-oidc/.well-known/openid-configuration'),
        'client_id' => env('OIDC_CLIENT_ID', ''),
        'client_secret' => env('OIDC_CLIENT_SECRET', ''),
        'redirect_uri' => env('OIDC_REDIRECT_URI', 'https://aurora.acumenus.net/api/auth/oidc/callback'),
        'scopes' => ['openid', 'profile', 'email', 'groups'],
        'allowed_groups' => array_values(array_filter(array_map(
            'trim',
            explode(',', (string) env('OIDC_ALLOWED_GROUPS', 'Aurora Admins'))
        ))),
    ],

];
