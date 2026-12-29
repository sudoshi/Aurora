"""Run once in a networkless container with an operator-supplied reference."""

import csv
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path

from contract import REVISION, ContractError, accepted_terms, read_candidates


def run(terms: list[str], reference: Path) -> dict:
    # Upstream can silently skip missing files, leaving a plausible but
    # incomplete ranking. Require coverage for every observed term.
    for term in terms:
        stem = term.replace(":", "_")
        weights = reference / "skewness" / stem
        candidates = reference / "Knowledgebase" / (stem + ".candidate_gene_list")
        if not weights.is_file() or not candidates.is_file():
            raise ContractError("The reference does not cover all observed terms.")
        with weights.open(encoding="utf-8") as stream:
            weight = float(stream.readline(1024).split("\t")[0])
        with candidates.open(encoding="utf-8") as stream:
            stream.readline(4096)
            has_rows = bool(stream.readline(4096).strip())
        if not math.isfinite(weight) or weight <= 0 or not has_rows:
            raise ContractError("Incomplete reference evidence.")

    with tempfile.TemporaryDirectory(dir="/tmp") as work:
        directory = Path(work)
        (directory / "observed.txt").write_text(
            "\n".join(terms) + "\n", encoding="ascii"
        )
        subprocess.run(
            [
                sys.executable,
                "-B",
                "/phen2gene/phen2gene.py",
                "-f",
                "observed.txt",
                "-d",
                str(reference),
                "-out",
                "./out",
                "-n",
                "result",
                "-w",
                "sk",
            ],
            cwd=work,
            timeout=90,
            check=True,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        result_file = directory / "out/result.associated_gene_list"
        if result_file.stat().st_size > 16 * 1024 * 1024:
            raise ContractError("Unexpected result size.")
        with result_file.open(encoding="utf-8", newline="") as stream:
            result = read_candidates(stream)
    return {"revision": REVISION, "observed_terms": len(terms), **result}


def main() -> int:
    try:
        body = sys.stdin.buffer.read(8193)
        if len(body) > 8192:
            raise ContractError("Input exceeds the process limit.")
        terms = json.loads(body)
        if not isinstance(terms, list):
            raise ContractError("Expected a list of observed terms.")
        checked = accepted_terms(
            {"phenotypicFeatures": [{"type": {"id": t}} for t in terms]}
        )
        print(json.dumps(run(checked, Path("/data")), allow_nan=False))
        return 0
    except ContractError as exc:
        print(str(exc), file=sys.stderr)
    except (
        csv.Error,
        OSError,
        ValueError,
        TypeError,
        OverflowError,
        RecursionError,
        subprocess.SubprocessError,
    ):
        print(
            "Ranking unavailable. Check the command and reference release.",
            file=sys.stderr,
        )
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
