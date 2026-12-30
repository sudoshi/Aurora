#!/usr/bin/env python3
"""Freeze one reviewed synthetic build without editing the Git index or copying host data."""

import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent.parent
# Only inputs needed to build or test the isolated project. No deployment .env,
# patient storage, DICOM data, worktrees, local dependency trees or build output.
INPUTS = (
    ".dockerignore", "docker-compose.beta.yml", "docker/beta", "docker/ohif", "docker/nginx/imaging",
    "scripts/beta.sh", "scripts/hosted-beta.sh", "scripts/test-backend.sh",
    "scripts/check-monitoring.sh", "scripts/fetch-example-scans.py", "scripts/load-example-scans.py",
    "scripts/package-beta.py",
    "backend/composer.json", "backend/composer.lock", "backend/artisan",
    "backend/app", "backend/bootstrap", "backend/config", "backend/database",
    "backend/resources", "backend/routes", "backend/tests", "backend/phpunit.xml",
    "backend/phpstan.neon", "backend/public/docs/openapi.yaml",
    "backend/public/index.php", "backend/public/favicon.ico", "backend/public/favicon.svg",
    "backend/public/fonts", "backend/public/image",
    "frontend/public", "frontend/src", "frontend/images", "frontend/vite.config.ts",
    "frontend/index.html", "frontend/package.json", "frontend/package-lock.json",
    "frontend/tsconfig.json", "frontend/eslint.config.js",
    "ai/app", "ai/integration", "ai/tests", "ai/Dockerfile", "ai/requirements.txt",
    "ai/requirements.lock", "ai/pytest.ini", "ai/.dockerignore",
    "e2e/tests", "e2e/package.json", "e2e/package-lock.json", "e2e/check-api.cjs",
    "e2e/tsconfig.json", "e2e/playwright.config.ts", "e2e/hosted-smoke.cjs",
    "LICENSE",
)
BLOCKED = {".git", ".auth", "node_modules", "vendor", "__pycache__", ".venv", "venv"}
SUFFIXES = (".key", ".env", ".pem", ".crt", ".dump", ".log", ".dcm", ".sqlite", ".pyc")


def safe_file(base: Path, item: Path) -> None:
    path = base / item
    if (item.is_absolute() or ".." in item.parts or set(item.parts) & BLOCKED
            or item.name.startswith(".env") or item.name.lower().endswith(SUFFIXES)
            or not path.is_file() or path.resolve() != path
            or any(ord(c) < 32 for c in str(item))):
        raise SystemExit(f"Unexpected release input: {item}")


def digest(base: Path) -> str:
    checksum = hashlib.sha256()
    for path in sorted(base.rglob("*")):
        if path.is_dir() and not path.is_symlink():
            continue
        relative = path.relative_to(base)
        safe_file(base, relative)
        mode = b"x" if path.stat().st_mode & 0o111 else b"-"
        checksum.update(mode + os.fsencode(relative) + b"\0")
        with path.open("rb") as source:
            checksum.update(hashlib.file_digest(source, "sha256").digest())
    return checksum.hexdigest()


def verify(path: Path) -> None:
    if not path.is_dir() or digest(path) != path.name:
        raise SystemExit("The release differs from its recorded source fingerprint.")


def freeze(destination: Path) -> Path:
    if destination.is_relative_to(ROOT):
        raise SystemExit("Use a release directory outside the checkout.")
    command = ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", *INPUTS]
    output = subprocess.check_output(command, cwd=ROOT)
    inputs = [Path(os.fsdecode(raw)) for raw in output.split(b"\0") if raw]
    if not inputs or not all((ROOT / name).exists() for name in INPUTS):
        raise SystemExit("Missing beta build inputs.")
    destination.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.TemporaryDirectory(dir=destination) as workspace:
        stage = Path(workspace) / "source"
        for item in inputs:
            safe_file(ROOT, item)
            target = stage / item
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / item, target)
            target.chmod(0o755 if (ROOT / item).stat().st_mode & 0o111 else 0o644)
        for required in ("backend/resources/data/hpo-example-terms.json",
                         "backend/public/docs/openapi.yaml", "frontend/src/App.tsx",
                         "backend/bootstrap/app.php", "docker/beta/web.Dockerfile"):
            safe_file(stage, Path(required))
        final = destination / digest(stage)
        if not final.exists():
            stage.rename(final)
        verify(final)
        return final


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--output-dir", type=Path, help="Parent directory for release snapshots")
    action.add_argument("--verify", type=Path, help="Check an existing release without using Git")
    args = parser.parse_args()
    os.umask(0o077)
    if args.verify:
        verify(args.verify.resolve())
        print("Source fingerprint verified.")
    else:
        print(freeze(args.output_dir.resolve()))
