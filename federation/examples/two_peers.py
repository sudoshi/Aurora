"""
Run two isolated federation relays on loopback and exchange one query each way.

    python -m examples.two_peers

Everything is synthetic and temporary: fresh keys, tokens, registries and cohorts
in a temp directory that is deleted on exit. No database and no traffic beyond
127.0.0.1. The end-to-end tests use the same helpers.
"""

import json
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx

from crypto import generate_institution_keypair

SERVICE_DIR = Path(__file__).resolve().parent.parent
MODEL = "fingerprint:clinical:synthetic"
DIMENSION = 256
STARTUP_SECONDS = 20


def unit_vector(axis: int) -> list[float]:
    return [1.0 if i == axis else 0.0 for i in range(DIMENSION)]


@dataclass(frozen=True)
class Peer:
    id: str
    url: str
    public_key: str
    directory: Path
    token: str = field(repr=False)

    def call(
        self, method: str, path: str, body: dict[str, Any] | None = None
    ) -> httpx.Response:
        return httpx.request(
            method,
            f"{self.url}{path}",
            json=body,
            headers={"X-Federation-Token": self.token},
            timeout=15,
            trust_env=False,
        )

    def trust(self, other: "Peer", allowed_inbound: list[str]) -> None:
        self.call(
            "POST",
            "/federation/peers/register",
            {
                "id": other.id,
                "name": f"Hospital {other.id}",
                "endpoint_url": other.url,
                "public_key": other.public_key,
                "allowed_inbound": allowed_inbound,
            },
        ).raise_for_status()

    def search(self, model: str = MODEL) -> dict[str, Any]:
        response = self.call(
            "POST",
            "/federation/similarity",
            {
                "embedding": unit_vector(0),
                "embedding_model": model,
                "source_institution_id": self.id,
            },
        )
        response.raise_for_status()
        return response.json()


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def _write_cohort(path: Path, condition: str, matching: int) -> None:
    similar = {
        "embedding": unit_vector(0),
        "age": 55,
        "conditions": [condition],
        "genomics": ["BRAF"],
    }
    unrelated = {"embedding": unit_vector(1), "age": 30, "conditions": ["ICD10CM:J45.909"]}
    path.write_text(
        json.dumps(
            {
                "embedding_model": MODEL,
                "patients": [similar] * matching + [unrelated] * 20,
            }
        )
    )


def _start(
    peer_id: str, directory: Path, condition: str, matching: int
) -> tuple[subprocess.Popen[bytes], Peer]:
    directory.mkdir()
    private, public = generate_institution_keypair()
    key_path = directory / "signing.key"
    key_path.touch(mode=0o600)
    key_path.write_text(private.hex())
    _write_cohort(directory / "cohort.json", condition, matching)
    port, token = _free_port(), secrets.token_urlsafe(24)
    inherited = {
        name: value
        for name, value in os.environ.items()
        if not name.upper().startswith("FEDERATION_") and "PROXY" not in name.upper()
    }
    with (directory / "relay.log").open("wb") as log:
        process = subprocess.Popen(
            [
                sys.executable, "-m", "uvicorn", "relay:app",
                "--app-dir", str(SERVICE_DIR),
                "--host", "127.0.0.1", "--port", str(port),
            ],
            cwd=directory,
            env={
                **inherited,
                "FEDERATION_INSTITUTION_ID": peer_id,
                "FEDERATION_SIGNING_KEY_PATH": str(key_path),
                "FEDERATION_LOCAL_API_TOKEN": token,
                "FEDERATION_RESPOND_ENABLED": "true",
                "FEDERATION_LOCAL_COHORT_PATH": str(directory / "cohort.json"),
                "FEDERATION_AUDIT_LOG_PATH": str(directory / "audit.jsonl"),
            },
            stdout=log,
            stderr=subprocess.STDOUT,
        )
    return process, Peer(
        peer_id, f"http://127.0.0.1:{port}", public.hex(), directory, token
    )


def _wait_until_healthy(process: subprocess.Popen[bytes], peer: Peer) -> None:
    deadline = time.monotonic() + STARTUP_SECONDS
    while time.monotonic() < deadline and process.poll() is None:
        try:
            if peer.call("GET", "/federation/health").is_success:
                return
        except httpx.TransportError:
            pass
        time.sleep(0.1)
    log = (peer.directory / "relay.log").read_text(errors="replace")
    raise RuntimeError(f"relay {peer.id} did not start:\n{log}")


@contextmanager
def running_peers(directory: Path) -> Iterator[tuple[Peer, Peer]]:
    """Two running relays: 'a' has 12 matching patients, 'b' has only 3."""
    started: list[tuple[subprocess.Popen[bytes], Peer]] = []
    try:
        started.append(_start("a", directory / "a", "ICD10CM:C43.9", 12))
        started.append(_start("b", directory / "b", "ICD10CM:C34.90", 3))
        for process, peer in started:
            _wait_until_healthy(process, peer)
        yield started[0][1], started[1][1]
    finally:
        for process, _ in started:
            process.terminate()
        for process, _ in started:
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def main() -> None:
    with (
        tempfile.TemporaryDirectory(prefix="aurora-federation-") as directory,
        running_peers(Path(directory)) as (a, b),
    ):
        a.trust(b, ["similarity"])
        b.trust(a, ["similarity"])
        print("b asks a (12 matches, reported as 10):")
        print(json.dumps(b.search(), indent=2))
        print("a asks b (3 matches, suppressed):")
        print(json.dumps(a.search(), indent=2))
        print("b's audit log:")
        print((b.directory / "audit.jsonl").read_text())


if __name__ == "__main__":
    main()
