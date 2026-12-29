#!/usr/bin/env python3
"""
Federated similarity through the AI service on two isolated instances.

    python3 federation/integration/smoke_ai.py [--keep]

See docs/federation/compose-smoke.md for what this does and does not prove.
"""

import json
import re
import secrets
import sys
from pathlib import Path
from typing import Any

from smoke import (
    APPROVED,
    MODEL,
    Stack,
    build_databases,
    check,
    in_parallel,
    launch,
)

OVERLAY = Path(__file__).resolve().parent / "compose.ai.yml"
# Marker text and the ten-digit patient ids written by seed.php.
PRIVATE = re.compile(r"canary|7[12]000000\d\d", re.IGNORECASE)
QUERY_FIELDS = {
    "query_id", "query_type", "payload", "source_institution_id",
    "target_institution_id", "max_results", "issued_at", "signature",
}
# Kept out of the command line, so that quoting cannot change the request.
CLIENT = """
import json, os, sys, urllib.error, urllib.request
request = urllib.request.Request(
    "http://127.0.0.1:8100/api/ai/similarity/federated",
    sys.stdin.buffer.read(), {"Content-Type": "application/json",
                              "Authorization": "Bearer " + os.environ["AI_SERVICE_TOKEN"]})
try:
    with urllib.request.urlopen(request, timeout=60) as reply:
        print(json.dumps({"status": reply.status, "body": json.load(reply)}))
except urllib.error.HTTPError as error:
    print(json.dumps({"status": error.code, "body": None}))
"""


def ask(stack: Stack, instance: str, patient: int, **fields: Any) -> dict[str, Any]:
    output = stack.compose(
        "exec", "-T", f"{instance}-ai", "python", "-c", CLIENT,
        stdin=json.dumps({"patient_id": patient, "top_k": 100, **fields}),
    ).stdout
    return json.loads(output)


def search(stack: Stack, instance: str, patient: int, **fields: Any) -> dict[str, Any]:
    result = ask(stack, instance, patient, **fields)
    check(f"{instance}-ai answers", result["status"] == 200, result)
    return result["body"]


def sql(stack: Stack, instance: str, statement: str) -> str:
    return stack.compose(
        "exec", "-T", f"{instance}-db", "psql", "-U", "smoke", "-d", "aurora_smoke",
        "-v", "ON_ERROR_STOP=1", "-Atqc", statement,
    ).stdout.strip()


def patient_id(stack: Stack, mrn: str) -> int:
    instance = mrn.split("-")[2].lower()
    return int(sql(stack, instance, f"SELECT id FROM clinical.patients WHERE mrn = '{mrn}'"))


def wire(stack: Stack, receiver: str) -> list[dict[str, Any]]:
    """Every message that reached this instance's relay, with the relay's reply."""
    recorded = stack.compose(
        "exec", "-T", f"{receiver}-tap", "cat", "/run/federation/wire.jsonl"
    ).stdout
    return [json.loads(line) for line in recorded.splitlines()]


def start_ai(stack: Stack, enabled: bool) -> None:
    stack.env["SMOKE_AI_FEDERATION"] = str(enabled).lower()
    stack.compose("up", "-d", "--wait", "--no-build", "--no-deps", "a-ai", "b-ai")


def prepare(stack: Stack) -> None:
    build_databases(stack)
    # Local search uses a different vector from federation. It is written directly here.
    for instance in ("a", "b"):
        sql(stack, instance, """
            INSERT INTO clinical.patient_embeddings (patient_id, model_version, embedding)
            SELECT id, 'smoke', ('[1' || repeat(',0', 767) || ']')::app.vector
            FROM clinical.patients""")
    for instance, result in zip(
        ("a", "b"), in_parallel(stack.export, [("a", APPROVED), ("b", APPROVED)]), strict=True
    ):
        check(f"{instance}: approved export", result.returncode == 0, result.stdout + result.stderr)
    stack.compose("up", "-d", "--wait", "--no-build", "a-relay", "b-relay", "a-tap", "b-tap")
    stack.register("a", "b", ["similarity"], host="tap")
    stack.register("b", "a", ["similarity"], host="tap")
    for instance in ("a", "b"):
        token = stack.relay(instance, "cat", "/run/federation/token")
        stack.env[f"SMOKE_{instance.upper()}_TOKEN"] = token
        stack.env[f"SMOKE_{instance.upper()}_AI_TOKEN"] = secrets.token_hex(32)


def check_isolation(stack: Stack) -> None:
    print("Isolation")
    probes = [
        (instance, host, port, "ai")
        for instance, other in (("a", "b"), ("b", "a"))
        for host, port in (
            (f"{instance}-db", 5432), (f"{instance}-relay", 8200), (f"{other}-db", 5432),
            (f"{other}-ai", 8100), (f"{other}-relay", 8200), (f"{other}-tap", 8200),
            ("1.1.1.1", 443),
        )
    ] + [("a", "b-ai", 8100, "relay"), ("b", "a-ai", 8100, "relay")]
    for (instance, host, _, service), reached in zip(
        probes, in_parallel(stack.can_connect, probes), strict=True
    ):
        expected = host.startswith(f"{instance}-")
        verb = "reaches" if expected else "cannot reach"
        check(f"{instance}-{service} {verb} {host}", reached is expected)


def check_refusals(stack: Stack, b_patient: int) -> None:
    print("Nothing leaves without permission")
    start_ai(stack, enabled=False)
    body = search(stack, "b", b_patient)
    check("federation is off by default", body["federation"]["status"] == "disabled", body)
    check("local search works without it", body["local_status"] == "ok" and body["results"], body)

    start_ai(stack, enabled=True)
    body = search(stack, "a", patient_id(stack, "CANARY-MRN-A-UNAPPROVED-1"))
    check(
        "a patient from an unapproved source is not sent",
        body["federation"]["status"] == "not_approved",
        body["federation"],
    )
    refused = ask(stack, "b", b_patient, filters={"conditions": ["CANARY free text"]})
    check("a free-text filter is refused", refused["status"] == 422, refused)
    check("the peers received nothing", wire(stack, "a") + wire(stack, "b") == [])


def check_answers(stack: Stack, b_patient: int) -> None:
    print("Federated similarity through the AI service")
    body = search(stack, "b", b_patient)
    federation = body["federation"]
    check("federation succeeds",
          (federation["status"], federation["peers_queried"], federation["peers_responded"])
          == ("ok", 1, 1), federation)
    check("the only aggregate comes from a",
          [x["institution_id"] for x in federation["aggregates"]] == ["a"], federation)
    aggregate = federation["aggregates"][0]
    check("a's 12 matches are reported as 10", aggregate["patient_count"] == 10, aggregate)
    check("only a's diagnosis code is present",
          aggregate["condition_counts"] == {"icd10cm:c43.9": 10}, aggregate)
    version = sql(
        stack, "b",
        f"SELECT encoder_version FROM clinical.patient_fingerprints WHERE patient_id = {b_patient}",
    )
    check("the model version matches b's stored fingerprint",
          aggregate["embedding_model"] == MODEL == f"fingerprint:clinical:{version}", aggregate)
    check("no name, free text or patient id in the aggregate",
          not PRIVATE.search(json.dumps(federation)), federation)

    # Without this, a leak check that can never match would also pass.
    check("the leak check recognizes b's local patient ids",
          PRIVATE.search(json.dumps(body["results"])) is not None)
    local_ids = {int(x) for x in sql(stack, "b", "SELECT id FROM clinical.patients").split()}
    check("patient rows are b's other 22 patients",
          {x["patient_id"] for x in body["results"]} == local_ids - {b_patient}
          and all(x["is_local"] for x in body["results"]) and body["remote_results"] == 0,
          body["results"])

    filters = {"conditions": ["ICD10CM:C43.9"], "genomics": ["BRAF"], "age_range": {"min": 50}}
    filtered = search(stack, "b", b_patient, filters=filters)
    check("coded filters apply on both sides",
          filtered["results"] == []
          and [x["patient_count"] for x in filtered["federation"]["aggregates"]] == [10],
          filtered)

    suppressed = search(stack, "a", patient_id(stack, "CANARY-MRN-A-SIMILAR-1"))["federation"]
    check("b's 3 matches are suppressed",
          (suppressed["status"], suppressed["aggregates"]) == ("ok", []), suppressed)


def check_wire(stack: Stack) -> None:
    print("What crossed between the relays")
    to_a, to_b = wire(stack, "a"), wire(stack, "b")
    check("every query was recorded", (len(to_a), len(to_b)) == (2, 1), (len(to_a), len(to_b)))
    messages = to_a + to_b
    check("no name, free text or patient id in any message",
          not PRIVATE.search(json.dumps(messages)))
    for message in messages:
        query, reply = json.loads(message["request"]), json.loads(message["response"])
        check("a query holds only the documented fields",
              set(query) == QUERY_FIELDS
              and set(query["payload"]) == {"embedding", "embedding_model", "filters", "top_k"}
              and len(query["payload"]["embedding"]) == 256, query)
        check("a reply holds no patient rows",
              message["status"] == 200 and reply["results"] == [], reply)
    tokens = [stack.env[f"SMOKE_{i}_TOKEN"] for i in ("A", "B")]
    check("no relay token crossed", not any(t in json.dumps(messages) for t in tokens))
    service_tokens = [stack.env[f"SMOKE_{i}_AI_TOKEN"] for i in ("A", "B")]
    check("no application token crossed",
          not any(t in json.dumps(messages) for t in service_tokens))


def check_failures(stack: Stack, b_patient: int) -> None:
    print("Failures keep local results")
    sql(stack, "b", "UPDATE clinical.patient_fingerprints SET encoder_version = 'other'"
        f" WHERE patient_id = {b_patient}")
    body = search(stack, "b", b_patient)
    check("a different model version gets no aggregate",
          (body["federation"]["status"], body["federation"]["aggregates"]) == ("unavailable", [])
          and wire(stack, "a")[-1]["status"] == 422, body["federation"])
    check("local results remain", len(body["results"]) == 22, body["results"])

    stack.compose("stop", "b-relay")
    body = search(stack, "b", b_patient)
    check("a stopped relay is reported as unavailable",
          body["federation"]["status"] == "unavailable", body["federation"])
    check("local results remain", len(body["results"]) == 22, body["results"])

    logs = stack.compose("logs", "--no-log-prefix").stdout
    check("no name, free text or patient id in any AI, relay or database log",
          not PRIVATE.search(logs), PRIVATE.findall(logs)[:5])


def run(stack: Stack) -> None:
    print("Building images", flush=True)
    stack.compose("build", "a-app", "a-relay", "a-ai")
    prepare(stack)
    b_patient = patient_id(stack, "CANARY-MRN-B-SIMILAR-1")
    check_refusals(stack, b_patient)
    check_isolation(stack)
    check_answers(stack, b_patient)
    check_wire(stack)
    check_failures(stack, b_patient)


if __name__ == "__main__":
    sys.exit(launch(run, "Federated similarity through the AI service", OVERLAY))
