"""Data crossing the one-shot process boundary."""

import csv
import math
import re
from typing import Any

REVISION = "47ab30af0751ff4d2060e9bf241c0a758cd0d7a3"
MAX_FEATURES = 256
LIMIT = 50


class ContractError(ValueError):
    """Only fixed diagnostic messages may reach stderr."""


def accepted_terms(packet: Any) -> list[str]:
    if not isinstance(packet, dict):
        raise ContractError("Expected one Phenopacket.")
    features = packet.get("phenotypicFeatures")
    if not isinstance(features, list) or not 1 <= len(features) <= MAX_FEATURES:
        raise ContractError("Provide between 1 and 256 phenotypic features.")
    statuses: dict[str, bool] = {}
    for feature in features:
        if not isinstance(feature, dict) or not isinstance(feature.get("type"), dict):
            raise ContractError("Every feature needs a type.")
        term = feature["type"].get("id")
        excluded = feature.get("excluded", False)
        if not isinstance(term, str) or not re.fullmatch(r"HP:[0-9]{7}", term):
            raise ContractError("Every feature needs a valid HPO identifier.")
        if type(excluded) is not bool:
            raise ContractError("Exclusion must be a boolean.")
        if term in statuses and statuses[term] != excluded:
            raise ContractError("A feature is both present and excluded.")
        statuses[term] = excluded
    terms = sorted(term for term, excluded in statuses.items() if not excluded)
    if not terms:
        raise ContractError("At least one observed feature is required.")
    return terms


def read_candidates(lines: Any) -> dict[str, Any]:
    """Check the whole table including rows outside the displayed sample."""
    reader = csv.reader(lines, delimiter="\t", strict=True)
    if next(reader, None) != ["Rank", "Gene", "ID", "Score", "Status"]:
        raise ContractError("Unexpected Phen2Gene header.")
    rows = []
    seen = set()
    previous = 1.0
    for rank, fields in enumerate(reader, start=1):
        if len(fields) != 5 or fields[0] != str(rank):
            raise ContractError("Invalid candidate ordering.")
        _, symbol, gene_id, value, status = fields
        try:
            score = float(value)
        except ValueError:
            raise ContractError("Invalid relative score.") from None
        if (
            not math.isfinite(score)
            or not 0 <= score <= previous
            or (rank == 1 and score != 1.0)
        ):
            raise ContractError("Invalid relative score.")
        if (
            not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,63}", symbol)
            or not re.fullmatch(r"[1-9][0-9]{0,11}", gene_id)
            or status not in ("SeedGene", "Predicted")
            or symbol in seen
        ):
            raise ContractError("Invalid candidate record.")
        seen.add(symbol)
        previous = score
        if rank <= LIMIT:
            rows.append(
                {
                    "rank": rank,
                    "symbol": symbol,
                    "gene_id": gene_id,
                    "relative_score": score,
                    "source_status": status,
                }
            )
    if not rows:
        raise ContractError("No candidate evidence was returned.")
    return {"candidates": rows, "total": len(seen), "truncated": len(seen) > LIMIT}
