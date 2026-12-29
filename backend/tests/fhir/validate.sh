#!/usr/bin/env bash
# Validates every FHIR R4 resource Aurora emits with the official HL7 validator.
# Needs Java 17+, a disposable test database (the usual DB_* variables) and
# FHIR_VALIDATOR_JAR, from https://github.com/hapifhir/org.hl7.fhir.core/releases
#
# Fails on any error, and on any code system without a definition except the
# external ones below. Terminology servers are not contacted, so membership of
# LOINC, SNOMED CT, RxNorm, CPT, HCPCS, ATC and ICD codes is not checked.
set -euo pipefail

: "${FHIR_VALIDATOR_JAR:?Set FHIR_VALIDATOR_JAR to the path of validator_cli.jar}"
cd "$(dirname "$0")/../.."

# HL7 publishes these systems without their codes, so the validator cannot
# resolve them offline. The URIs are the ones HL7 terminology lists.
external_systems=(
  'http://www.cms.gov/Medicare/Coding/ICD10'                # ICD-10-PCS
  'http://www.cms.gov/Medicare/Coding/HCPCSReleaseCodeSets' # HCPCS Level II
  'http://www.whocc.no/atc'                                 # ATC
)

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/resources"

FHIR_R4_OUTPUT_DIR="$work/resources" ./vendor/bin/pest tests/Feature/Interop/FhirR4ExportTest.php
[ -n "$(ls -A "$work/resources")" ] || { echo "No FHIR resources were exported" >&2; exit 1; }

status=0
java -Xmx4g -jar "$FHIR_VALIDATOR_JAR" "$work/resources" tests/fhir/definitions \
  -version 4.0.1 -ig hl7.fhir.uv.genomics-reporting#3.0.0 -ig tests/fhir/definitions \
  -tx n/a -level warnings > "$work/validator.log" 2>&1 || status=$?

if [ "$status" -ne 0 ]; then
  cat "$work/validator.log"
  exit "$status"
fi
grep -q '^Success: 0 errors' "$work/validator.log" || { cat "$work/validator.log"; echo "The validator reported no results" >&2; exit 1; }

undefined=$(sed -n "s/.*A definition for CodeSystem '\([^']*\)' could not be found.*/\1/p" "$work/validator.log" | sort -u)
unexpected=$(grep -vxF "$(printf '%s\n' "${external_systems[@]}")" <<< "$undefined" | grep . || true)
if [ -n "$unexpected" ]; then
  printf 'Code systems without a definition:\n%s\n' "$unexpected" >&2
  exit 1
fi

echo "FHIR validation passed: $(grep -c '^Success: 0 errors' "$work/validator.log") files, 0 errors."
echo "Not resolvable offline, codes unchecked: $(tr '\n' ' ' <<< "$undefined")"
