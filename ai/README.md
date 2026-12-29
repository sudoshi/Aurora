# Aurora AI service

Laravel calls this private FastAPI service using a dedicated service identity. A normal browser talks to Laravel. The synthetic beta uses local structured-record calculations and explicit unavailable states. External inference, agent execution, reference lookups and peer exchange are off.

- [Service configuration](../docs/ai/service-access.md) describes client authentication and the private boundary.
- [Fingerprints](../docs/ai/fingerprints.md) documents the structured encoder, comparable versions and outcome limits.
- [Image comparisons](../docs/ai/response-comparisons.md) describes missing, ambiguous and unsupported inputs.
- [Decision review](../docs/ai/decision-quality.md) describes provenance and human review.
- [Relay tests](../docs/federation/compose-smoke.md) cover local results when peer exchange is unavailable.

## Run checks

The image uses Python 3.12. The workflow also runs Python 3.13. The requirements and constraints files travel together. From the repository root, build the service and run its unit and contract suite without runtime network access.

```bash
docker build -t aurora-ai-check:local ai
docker run --rm --network none aurora-ai-check:local sh -ec '
  python -m pip check
  ruff check app/ --select E,F,W --ignore E501
  ruff format app/ --check
  mypy app/ --ignore-missing-imports --no-error-summary
  python -m pytest tests/ -q
'
```

Alternatively run `scripts/bootstrap-ai.sh`, then `(cd ai && .venv/bin/python -m pytest tests/ -q)`. The bootstrap requires uv or Python 3.12 and uses `ai/.venv`. The older `ai/venv` is independent. Keep site environment files outside the test checkout. The [coverage configuration](pytest.ini) includes all of `app` and requires 70%.

For PostgreSQL integration, use `scripts/beta.sh contracts` in a disposable [beta stack](../docs/deployment/beta.md). It verifies the UI call paths against FastAPI, then executes tests against a migrated database. Do not connect a developer instance to a hosted or clinical database.

## Activation boundaries

Tests for knowledge capture, memory and planning cover internal libraries. They do not connect those libraries to user actions. Production use would require reviewed schemas, approval by the person taking an action, cross-worker plan ownership, controlled sharing, retention and audit controls. The current beta does not give an assistant authority to perform writes on a user's behalf.
