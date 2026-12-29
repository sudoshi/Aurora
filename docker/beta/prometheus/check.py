"""Verify the private Prometheus endpoints without exposing their token."""

import os
import sys
from urllib.request import Request, urlopen

from prometheus_client.parser import text_string_to_metric_families

token = os.getenv("METRICS_TOKEN")
if not token:
    sys.exit("Metrics disabled. Supply a dedicated BETA_METRICS_TOKEN before starting.")


def collect(url: str) -> dict:
    request = Request(url, headers={"Authorization": f"Bearer {token}"})
    with urlopen(request, timeout=10) as response:
        data = response.read().decode()
    return {family.name: family for family in text_string_to_metric_families(data)}


api = collect("http://web:8081/api/metrics")
ai = collect("http://127.0.0.1:8100/internal/metrics")
for name, expected in {
    "aurora_up": 1,
    "aurora_dependency_up": 3,
    "aurora_metrics_store_up": 1,
    "aurora_heartbeat_up": 2,
    "aurora_reverb_up": 1,
}.items():
    samples = api[name].samples
    if len(samples) != expected or any(s.value != 1 for s in samples):
        sys.exit(f"Service check failed for {name}")
for name in ("aurora_failed_jobs", "aurora_queue_pending_jobs"):
    if api[name].samples[0].value < 0:
        sys.exit(f"Could not measure {name}")
if api["aurora_http_duration_seconds"].type != "histogram":
    sys.exit("No HTTP latency histogram")
for name in ("aurora_ai_duration_seconds", "aurora_evidence_duration_seconds"):
    if ai[name].type != "histogram":
        sys.exit(f"No histogram for {name}")
print(f"Verified {len(api)} API and {len(ai)} AI metric families and service heartbeats.")
