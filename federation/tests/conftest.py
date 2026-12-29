"""Make the service modules importable when CI runs a bare `pytest tests/`."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
