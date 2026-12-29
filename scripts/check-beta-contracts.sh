#!/usr/bin/env bash
# Fast wiring guard. The focused runtime tests and browser tests prove behavior.
set -euo pipefail
cd "$(dirname "$0")/.."
require() {
    local pattern=$1 file=$2
    if ! grep -Eq "$pattern" "$file"; then
        echo "Missing release contract in $file" >&2
        exit 1
    fi
}
if grep -Eiq '\bstub\b' frontend/src/lib/echo.ts; then
    echo 'Realtime transport still has a stub marker.' >&2
    exit 1
fi
require 'new Echo\(' frontend/src/lib/echo.ts
require 'test_.*segmentation' ai/tests/test_imaging_provenance.py
require 'verified.*False|not .*verified' ai/tests/test_imaging_provenance.py
require 'test_.*(degraded|unavailable|ollama)' ai/tests/test_decision_support_advisory.py
require 'fails auto-link explicitly instead of returning stub success' backend/tests/Feature/Api/ImagingStudyApiTest.php
require 'E2E_REALTIME' e2e/tests/realtime.spec.ts
require 'genomics,imaging' docker-compose.beta.yml
echo 'Realtime, queue and AI provenance checks are present.'
