"""Match the actual SPA proxy targets against the registered AI operations."""

import json
import re
import sys

from app.main import app


def main() -> None:
    calls = set(json.load(sys.stdin))
    expected = {
        verb + " " + re.sub(r"\{[^{}]+\}", "{}", path)
        for path, entry in app.openapi()["paths"].items()
        for verb in entry
    }
    if not calls:
        sys.exit("No AI calls found in the frontend source.")
    if missing := calls - expected:
        sys.exit("Missing AI service operations: " + ", ".join(sorted(missing)))
    print(f"Verified {len(calls)} SPA operations against the AI service.")


if __name__ == "__main__":
    main()
