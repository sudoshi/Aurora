#!/usr/bin/env python3
"""
Two-instance federation smoke test. Needs Docker Compose and Python 3.11+.

    python3 federation/integration/smoke.py [--keep]

See docs/federation/compose-smoke.md for what this does and does not prove.
"""

import argparse
import json
import os
import secrets
import subprocess
import sys
from collections.abc import Callable, Iterable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

COMPOSE_FILE = Path(__file__).resolve().parent / "compose.yml"
MODEL = "fingerprint:clinical:smoke"
SIMILAR = [1.0] + [0.0] * 255
APPROVED = {
    "FEDERATION_EXPORT_ENABLED": "true",
    "FEDERATION_EXPORT_APPROVED_SOURCES": "synthetic",
}


class SmokeFailure(Exception):
    pass


def check(name: str, passed: bool, detail: object = "") -> None:
    if not passed:
        raise SmokeFailure(f"{name}: {detail}")
    print(f"  ok  {name}", flush=True)


def in_parallel(work: Callable[..., Any], arguments: Iterable[tuple[Any, ...]]) -> list[Any]:
    """Run independent steps together; the first failure is raised."""
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = [pool.submit(work, *args) for args in arguments]
        return [future.result() for future in futures]


class Stack:
    def __init__(self, project: str, *overlays: Path) -> None:
        self.project = project
        self.files = [arg for path in (COMPOSE_FILE, *overlays) for arg in ("-f", str(path))]
        # Compose settings from the caller's shell must not redirect this run.
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("COMPOSE_")}

    def compose(
        self, *args: str, stdin: str = "", ok: bool = True
    ) -> subprocess.CompletedProcess[str]:
        command = [
            "docker", "compose", "--env-file", os.devnull,
            "-p", self.project, *self.files, *args,
        ]
        result = subprocess.run(
            command, input=stdin, capture_output=True, text=True, env=self.env,
            timeout=900, check=False,
        )
        if ok and result.returncode != 0:
            raise SmokeFailure(
                f"{' '.join(args[:6])} failed:\n{result.stdout[-3000:]}{result.stderr[-3000:]}"
            )
        return result

    def app(
        self, instance: str, *command: str, env: dict[str, str] | None = None, ok: bool = True
    ) -> subprocess.CompletedProcess[str]:
        flags = [f"--env={k}={v}" for k, v in (env or {}).items()]
        return self.compose(
            "run", "--rm", "-T", "--no-deps", *flags, f"{instance}-app", *command, ok=ok
        )

    def export(
        self, instance: str, env: dict[str, str], source: str = "synthetic"
    ) -> subprocess.CompletedProcess[str]:
        return self.app(
            instance, "php", "artisan", "federation:export-snapshot",
            "--representation=clinical", f"--source={source}", "--approved-by=Smoke Test",
            env=env, ok=False,
        )

    def relay(self, instance: str, *command: str, stdin: str = "") -> str:
        return self.compose("exec", "-T", f"{instance}-relay", *command, stdin=stdin).stdout

    def call(self, instance: str, path: str, body: dict[str, Any]) -> dict[str, Any]:
        output = self.relay(
            instance, "python", "/app/integration/call.py", "POST", path, stdin=json.dumps(body)
        )
        result = json.loads(output)
        check(f"{instance}: POST {path} succeeds", result["status"] == 200, result)
        return result["body"]

    def register(
        self, owner: str, peer: str, allowed: list[str], host: str = "relay"
    ) -> None:
        self.call(
            owner,
            "/federation/peers/register",
            {
                "id": peer,
                "name": f"Instance {peer}",
                "endpoint_url": f"http://{peer}-{host}:8200",
                "public_key": self.relay(peer, "cat", "/run/federation/public.key"),
                "allowed_inbound": allowed,
            },
        )

    def search(self, instance: str) -> dict[str, Any]:
        return self.call(
            instance,
            "/federation/similarity",
            {
                "embedding": SIMILAR,
                "embedding_model": MODEL,
                "source_institution_id": instance,
            },
        )

    def can_connect(
        self, instance: str, host: str, port: int, service: str = "relay"
    ) -> bool:
        code = (
            "import socket,sys\n"
            "try: socket.create_connection((sys.argv[1], int(sys.argv[2])), 3).close()\n"
            "except OSError: print('no')\n"
            "else: print('yes')"
        )
        return self.compose(
            "exec", "-T", f"{instance}-{service}", "python", "-c", code, host, str(port)
        ).stdout.strip() == "yes"


def build_databases(stack: Stack) -> None:
    print("Two databases, migrated and seeded by Aurora")
    stack.compose("up", "-d", "--wait", "a-db", "b-db")

    def prepare(instance: str, expected: int) -> str:
        stack.app(instance, "php", "artisan", "migrate", "--force")
        seeded = stack.app(instance, "php", "/opt/smoke/seed.php", instance).stdout
        check(f"{instance}: seeded", f"{expected} patients seeded" in seeded, seeded)
        return stack.compose(
            "exec", "-T", f"{instance}-db", "psql", "-U", "smoke", "-d", "aurora_smoke",
            "-Atc", "SELECT system_identifier FROM pg_control_system()",
        ).stdout.strip()

    identities = in_parallel(prepare, [("a", 42), ("b", 23)])
    check("databases are separate PostgreSQL clusters", len(set(identities)) == 2, identities)


def export_snapshots(stack: Stack) -> None:
    print("Snapshots from the real exporter")
    default, unapproved = in_parallel(
        stack.export, [("a", {}, "synthetic"), ("a", APPROVED, "tcia")]
    )
    check("export is refused by default", default.returncode != 0 and "disabled" in default.stdout)
    check(
        "unapproved source is refused",
        unapproved.returncode != 0 and "APPROVED_SOURCES" in unapproved.stdout,
    )
    listing = stack.app("a", "ls", "-A", "/snapshot").stdout.strip()
    check("refused exports leave no file", listing == "", listing)
    results = in_parallel(stack.export, [("a", APPROVED), ("b", APPROVED)])
    for instance, result in zip(("a", "b"), results, strict=True):
        check(f"{instance}: approved export", result.returncode == 0, result.stdout + result.stderr)


def check_isolation(stack: Stack) -> None:
    print("Isolation")
    snapshots = {i: stack.relay(i, "cat", "/snapshot/cohort.json") for i in ("a", "b")}
    parsed = {i: json.loads(text) for i, text in snapshots.items()}
    sizes = {i: len(data["patients"]) for i, data in parsed.items()}
    check("snapshots hold approved patients only", sizes == {"a": 32, "b": 23}, sizes)
    codes = {i: {c for p in d["patients"] for c in p["conditions"]} for i, d in parsed.items()}
    check("each relay sees only its own cohort", not codes["a"] & codes["b"], codes)
    check(
        "no identifier or free text in either snapshot",
        not any("canary" in text.lower() for text in snapshots.values()),
    )
    probes = [
        (instance, host, port)
        for instance, other in (("a", "b"), ("b", "a"))
        for host, port in (
            (f"{other}-relay", 8200), ("a-db", 5432), ("b-db", 5432), ("1.1.1.1", 443)
        )
    ]
    for (instance, host, _), reached in zip(
        probes, in_parallel(stack.can_connect, probes), strict=True
    ):
        expected = host.endswith("-relay")
        verb = "reaches" if expected else "cannot reach"
        check(f"{instance}-relay {verb} {host}", reached is expected)
    ids = stack.compose("ps", "-q").stdout.split()
    published = subprocess.run(
        ["docker", "inspect", "--format", "{{json .HostConfig.PortBindings}}", *ids],
        capture_output=True, text=True, check=True,
    ).stdout.split()
    check("no container publishes a port", set(published) <= {"{}", "null"}, published)


def check_federation(stack: Stack) -> None:
    print("Federated queries")
    stack.register("a", "b", [])
    stack.register("b", "a", ["similarity"])
    refused = stack.search("b")
    check(
        "registration alone gives no access",
        (refused["peers_queried"], refused["peers_responded"]) == (1, 0),
        refused,
    )

    stack.register("a", "b", ["similarity"])
    answer = stack.search("b")
    aggregates = answer["aggregates"]
    check("b receives one aggregate from a",
          [x["institution_id"] for x in aggregates] == ["a"], answer)
    check("a's 12 matches are reported as 10", aggregates[0]["patient_count"] == 10, aggregates)
    check("only a's diagnosis code is present",
          aggregates[0]["condition_counts"] == {"icd10cm:c43.9": 10}, aggregates)
    check("no patient rows are returned", answer["results"] == [], answer)

    suppressed = stack.search("a")
    check(
        "b's 3 matches are suppressed",
        suppressed["peers_responded"] == 1 and suppressed["aggregates"] == [],
        suppressed,
    )

    stack.app("a", "php", "/opt/smoke/seed.php", "withdraw")
    result = stack.export("a", APPROVED)
    check("a: re-export after withdrawal", result.returncode == 0, result.stdout + result.stderr)
    after = stack.search("b")["aggregates"]
    check("the running relay uses the new snapshot",
          [x["patient_count"] for x in after] == [5], after)

    audit = stack.relay("a", "cat", "/run/federation/audit.jsonl")
    outcomes = [json.loads(line)["outcome"] for line in audit.splitlines()]
    check("a audited every query from b",
          outcomes == ["policy_denied", "answered", "answered"], outcomes)


def run(stack: Stack) -> None:
    print("Building images", flush=True)
    stack.compose("build", "a-app", "a-relay")
    build_databases(stack)
    export_snapshots(stack)
    stack.compose("up", "-d", "--wait", "--no-build", "a-relay", "b-relay")
    check_isolation(stack)
    check_federation(stack)


def launch(run: Callable[[Stack], None], description: str, *overlays: Path) -> int:
    """Run a test in a new Compose project and remove the project afterwards."""
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument("--keep", action="store_true", help="leave the stack running")
    keep = parser.parse_args().keep

    stack = Stack(f"aurora-fed-smoke-{secrets.token_hex(4)}", *overlays)
    print(f"Compose project {stack.project}")
    try:
        run(stack)
        print("PASS")
        return 0
    except (SmokeFailure, subprocess.TimeoutExpired) as exc:
        services = ["a-relay", "b-relay", *(["a-ai", "b-ai"] if overlays else [])]
        logs = stack.compose("logs", "--tail=20", *services, ok=False)
        print(f"{logs.stdout}\nFAIL  {exc}", file=sys.stderr)
        return 1
    finally:
        cleanup = ["--profile", "tools", "down", "--volumes", "--remove-orphans"]
        if keep:
            print(f"Kept. Remove with: docker compose -p {stack.project} {' '.join(stack.files)} "
                  + " ".join(cleanup))
        elif stack.compose(*cleanup, ok=False).returncode != 0:
            print(f"Cleanup failed for project {stack.project}", file=sys.stderr)


if __name__ == "__main__":
    sys.exit(launch(run, "Two-instance federation smoke test"))
