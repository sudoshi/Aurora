<?php

return [
    // Off unless the imaging overlay is deployed (docs/deployment/imaging-viewer.md).
    'enabled' => filter_var(env('IMAGING_VIEWER_ENABLED', false), FILTER_VALIDATE_BOOL),

    // Lifetime of the viewer cookie, and the window in which repeat views of a
    // study share one audit row.
    'session_minutes' => 15,
];
