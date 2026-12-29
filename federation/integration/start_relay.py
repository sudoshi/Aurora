"""Container entry point: create throwaway credentials, then run the real relay."""

import os
import secrets
import sys
from pathlib import Path

sys.path.insert(0, "/app")

from crypto import generate_institution_keypair

STATE = Path("/run/federation")


def main() -> None:
    os.umask(0o077)
    private, public = generate_institution_keypair()
    token = secrets.token_urlsafe(32)
    (STATE / "signing.key").write_text(private.hex())
    (STATE / "public.key").write_text(public.hex())
    (STATE / "token").write_text(token)
    os.environ.update(
        FEDERATION_SIGNING_KEY_PATH=str(STATE / "signing.key"),
        FEDERATION_LOCAL_API_TOKEN=token,
        FEDERATION_RESPOND_ENABLED="true",
        FEDERATION_LOCAL_COHORT_PATH="/snapshot/cohort.json",
        FEDERATION_AUDIT_LOG_PATH=str(STATE / "audit.jsonl"),
    )
    os.execvp(
        "uvicorn",
        ["uvicorn", "relay:app", "--app-dir", "/app", "--host", "0.0.0.0", "--port", "8200"],
    )


if __name__ == "__main__":
    main()
