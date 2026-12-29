"""Call the relay in this container: call.py METHOD PATH [< json]. Prints JSON."""

import json
import sys
from pathlib import Path

import httpx


def main() -> None:
    method, path = sys.argv[1:3]
    body = None if method == "GET" else json.load(sys.stdin)
    token = Path("/run/federation/token").read_text()
    response = httpx.request(
        method,
        f"http://127.0.0.1:8200{path}",
        json=body,
        headers={"X-Federation-Token": token},
        timeout=30,
        trust_env=False,
    )
    print(json.dumps({"status": response.status_code, "body": response.json()}))
    sys.exit(0 if method != "GET" or response.is_success else 1)


if __name__ == "__main__":
    main()
