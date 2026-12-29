#!/usr/bin/env bash
# Prepare the local AI development environment without replacing ai/venv.
set -euo pipefail
cd "$(dirname "$0")/../ai"
if [[ ! -e .venv ]]; then
    if command -v uv >/dev/null; then
        uv venv --python 3.12 .venv
    else
        python3.12 -m venv .venv
    fi
fi
.venv/bin/python -c 'import sys; assert sys.version_info[:2] == (3,12), "Use Python 3.12 for ai/.venv"'
if command -v uv >/dev/null; then
    uv pip install --python .venv/bin/python -r requirements.txt -c requirements.lock
    uv pip check --python .venv/bin/python
else
    .venv/bin/python -m pip install -r requirements.txt -c requirements.lock
    .venv/bin/python -m pip check
fi
