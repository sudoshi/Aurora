"""Run with python3 -m unittest discover docker/phen2gene after building the pinned image."""

import json
import math
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from contract import REVISION, ContractError, accepted_terms, read_candidates
from run import container_command, prioritize


def feature(term: str, excluded: bool = False) -> dict:
    return {"type": {"id": term, "label": "Private marker"}, "excluded": excluded}


def packet() -> dict:
    return {
        "id": "odyssey-private-marker",
        "subject": {"id": "subject-private-marker"},
        "phenotypicFeatures": [
            feature("HP:9999992"),
            feature("HP:9999991"),
            feature("HP:9999992"),
            feature("HP:9999993", True),
        ],
    }


def write_reference(root: Path) -> None:
    # Fictional identifiers and weights. No biological knowledge base needed.
    (root / "Knowledgebase").mkdir()
    (root / "skewness").mkdir()
    for digit, symbol in [(1, "FIXTUREONE"), (2, "FIXTURETWO")]:
        key = f"HP_999999{digit}"
        (root / "skewness" / key).write_text(f"{digit}\n")
        (root / "Knowledgebase" / (key + ".candidate_gene_list")).write_text(
            "Rank\tGene\tID\tScore\tStatus\n"
            f"1\t{symbol}\t9000000{digit}\t1\tSeedGene\n"
            "2\tSHAREDDEMO\t90000003\t0.5\tPredicted\n"
        )


class TestContract(unittest.TestCase):
    def test_only_unique_observed_terms_cross_the_process_boundary(self):
        with tempfile.TemporaryDirectory() as root:
            db = Path(root)
            write_reference(db)
            cmd = container_command(db)
            self.assertIn("--network=none", cmd)
            self.assertIn("--read-only", cmd)
            self.assertIn("--cap-drop=ALL", cmd)
            self.assertIn("--pull=never", cmd)
            self.assertEqual(sum("dst=" in arg for arg in cmd), 1)
            with patch("run.subprocess.run") as start:
                start.return_value = subprocess.CompletedProcess(
                    cmd, 1, b"private marker", b"private marker"
                )
                with self.assertRaisesRegex(ContractError, "^Ranking unavailable"):
                    prioritize(packet(), db, "fixture")
            args, kwargs = start.call_args
            self.assertEqual(args, (cmd,))
            self.assertEqual(json.loads(kwargs["input"]), ["HP:9999991", "HP:9999992"])
            self.assertNotIn("private marker", str(start.call_args).lower())

    def test_refuses_ambiguous_incomplete_or_unusable_input(self):
        one = feature("HP:9999991")
        for features in [
            [],
            [{}],
            [feature("9999991")],
            [feature("HP:12345678")],
            [feature("HP:9999991", True)],
            [one, feature("HP:9999991", True)],
            [one | {"excluded": "false"}],
            [one] * 257,
            "unexpected",
        ]:
            with (
                self.subTest(features_type=type(features)),
                self.assertRaises(ContractError),
            ):
                accepted_terms({"phenotypicFeatures": features})

    def test_unusable_output_fails_as_a_whole(self):
        header = "Rank\tGene\tID\tScore\tStatus"
        for body in [
            [],
            ["wrong header"],
            [header],
            [header, "1\tA\t1\t0.5\tSeedGene"],
            [header, "2\tA\t1\t1\tSeedGene"],
            [header, "1\tA\t1\tnan\tSeedGene"],
            [header, "1\tA\t1\t1\tUnknown"],
            [header, "1\tA\t1\t1\tSeedGene", "2\tA\t1\t0.2\tPredicted"],
        ]:
            with self.assertRaises(ContractError):
                read_candidates(body)

    def test_bounds_a_valid_table_and_checks_the_remaining_rows(self):
        lines = ["Rank\tGene\tID\tScore\tStatus"] + [
            f"{i}\tDEMO{i}\t{i}\t{1 / i}\tSeedGene" for i in range(1, 103)
        ]
        result = read_candidates(lines)
        self.assertEqual(result["total"], 102)
        self.assertEqual(len(result["candidates"]), 50)
        self.assertTrue(result["truncated"])
        with self.assertRaises(ContractError):
            read_candidates(lines + ["103\tBAD\t103\tinf\tSeedGene"])

    def test_real_cli_with_invented_reference_files(self):
        with tempfile.TemporaryDirectory() as root:
            db = Path(root)
            write_reference(db)
            if os.getuid() == 0:
                for entry in [db, *db.rglob("*")]:
                    entry.chmod(0o755 if entry.is_dir() else 0o644)
            report = prioritize(packet(), db, "invented-v1")
            self.assertEqual(report["revision"], REVISION)
            self.assertEqual(report["observed_terms"], 2)
            self.assertTrue(report["research_use_only"])
            self.assertFalse(report["clinically_validated"])
            self.assertNotIn("private", str(report).lower())
            self.assertEqual(report["total"], 3)
            self.assertEqual(
                [r["symbol"] for r in report["candidates"]],
                ["FIXTURETWO", "SHAREDDEMO", "FIXTUREONE"],
            )
            for row, expected in zip(report["candidates"], [1, 0.75, 0.5], strict=True):
                self.assertTrue(math.isclose(row["relative_score"], expected))
            # Omitting an observed term must block the entire result.
            (db / "skewness" / "HP_9999991").unlink()
            with self.assertRaises(ContractError):
                prioritize(packet(), db, "invented-v1")
