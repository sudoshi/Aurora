<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Federation snapshot export
    |--------------------------------------------------------------------------
    |
    | `federation:export-snapshot` writes the de-identified cohort file that the
    | federation relay answers peers from. Nothing can be exported until it is
    | enabled here and each patient source (clinical.patients.source_type) is
    | listed. Patients with no source_type can never be exported.
    |
    */
    'export' => [
        'enabled' => (bool) env('FEDERATION_EXPORT_ENABLED', false),

        'approved_sources' => array_values(array_filter(array_map(
            'trim',
            explode(',', (string) env('FEDERATION_EXPORT_APPROVED_SOURCES', '')),
        ))),

        // Must match the relay's FEDERATION_LOCAL_COHORT_PATH.
        'path' => env('FEDERATION_EXPORT_PATH') ?: storage_path('app/private/federation/cohort.json'),

        // Smaller cohorts would always be suppressed by the relay (k >= 5).
        'min_patients' => max(5, (int) env('FEDERATION_EXPORT_MIN_PATIENTS', 5)),
    ],
];
