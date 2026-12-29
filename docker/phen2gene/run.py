"""Prioritize a local Aurora Phenopacket without granting the tool access to it."""

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

from contract import REVISION, ContractError, accepted_terms

IMAGE = "aurora-phen2gene:" + REVISION[:12]
MAX_INPUT = 1_048_576


def container_command(reference: Path) -> list[str]:
    db = reference.resolve(strict=True)
    if "," in str(db) or not all(
        (db / name).is_dir() for name in ("skewness", "Knowledgebase")
    ):
        raise ContractError("Select a dedicated H2GKB directory.")
    user = f"{os.getuid()}:{os.getgid()}" if os.getuid() else "65534:65534"
    return [
        "docker",
        "run",
        "--rm",
        "--pull=never",
        "-i",
        "--network=none",
        "--read-only",
        "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=64m,mode=1777",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "--pids-limit=32",
        "--cpus=1",
        "--memory=768m",
        "--user",
        user,
        "--mount",
        f"type=bind,src={db},dst=/data,readonly",
        IMAGE,
    ]


def prioritize(packet: dict, reference: Path, release: str) -> dict:
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}", release):
        raise ContractError("Provide a short reference release identifier.")
    terms = accepted_terms(packet)
    result = subprocess.run(
        container_command(reference),
        input=json.dumps(terms).encode("ascii"),
        capture_output=True,
        timeout=120,
        check=False,
    )
    # Never echo captured stdout/stderr from a failed external program.
    if result.returncode or len(result.stdout) > 32768:
        raise ContractError(
            "Ranking unavailable. Verify the local image and full term coverage."
        )
    data = json.loads(result.stdout)
    if (
        not isinstance(data, dict)
        or data.get("revision") != REVISION
        or data.get("observed_terms") != len(terms)
        or not isinstance(data.get("candidates"), list)
        or not data["candidates"]
    ):
        raise ContractError("Incompatible response from the isolated tool.")
    return {
        "tool": "Phen2Gene",
        "reference_release": release,
        "weighting": "sk",
        "research_use_only": True,
        "clinically_validated": False,
        "scope": "Observed HPO terms only. Relative scores are not probabilities.",
        **{
            key: data[key]
            for key in (
                "revision",
                "observed_terms",
                "total",
                "truncated",
                "candidates",
            )
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", required=True, type=Path)
    parser.add_argument("--release", required=True)
    args = parser.parse_args()
    try:
        body = sys.stdin.buffer.read(MAX_INPUT + 1)
        if len(body) > MAX_INPUT:
            raise ContractError("The Phenopacket exceeds 1 MiB.")
        answer = prioritize(json.loads(body), args.reference, args.release)
        print(json.dumps(answer, allow_nan=False, indent=2))
        return 0
    except ContractError as exc:
        print(str(exc), file=sys.stderr)
    except subprocess.TimeoutExpired:
        print("The isolated tool exceeded its time limit.", file=sys.stderr)
    except (OSError, ValueError, KeyError, RecursionError):
        print(
            "Cannot process this Phenopacket. Verify the input and local installation.",
            file=sys.stderr,
        )
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
