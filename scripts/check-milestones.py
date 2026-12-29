#!/usr/bin/env python3
"""Check both Aurora planning registers and emit a deterministic handoff summary."""

import argparse
from collections import Counter
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent.parent
PLAN = ROOT / ".planning"
GA = PLAN / "GA-READINESS-PLAN.md"
PRODUCT = PLAN / "comprehensive-app-completion-todo.md"
REPORT = PLAN / "beta-milestones.json"
SIZES = (10, 8, 11, 10, 6, 5, 4, 6, 5, 5, 5, 6, 4, 7, 7)
STATES = {"x": "complete", "~": "partial", " ": "open", "-": "deferred"}
ROW = re.compile(r"^[ \t]*- \[(.)\] (.+)$", re.MULTILINE)
TASK = re.compile(r"^\*\*(W\d+-T\d{2}b?) \((P[0-3]|OUT-OF-GA)\)\*\* (.+)$")
PAGES = [
    GA, PRODUCT, PLAN / "STATE.md", PLAN / "ROADMAP.md",
    *[ROOT / p for p in (
        "README.md", "CONTRIBUTING.md", "SECURITY.md", "CHANGELOG.md",
        "docs/BETA-READINESS.md", "docs/architecture/beta.md",
        "docs/testing/beta.md", "docs/testing/verification.md", "docs/testing/performance.md",
        "docs/deployment/beta.md", "docs/deployment/hosted-beta.md",
        "docs/deployment/release-process.md", "docs/deployment/ga-operator-checklist.md",
        "docs/ux/beta.md", "docs/testing/participant-feedback.md", "docs/README.md",
        "docs/testing/team-invite.md", "docs/deployment/restore-drill.md",
        "docs/deployment/beta-monitoring.md", PLAN / "codebase/CONCERNS.md",
        "docs/api/README.md", "docs/api/openapi.md", "ai/README.md",
    )],
]


def check_links():
    for page in PAGES:
        for link in re.findall(r"\]\(([^)\s]+)\)", page.read_text()):
            if link.startswith(("http:", "https:", "mailto:", "#")):
                continue
            target = (page.parent / link.split("#")[0]).resolve()
            if target == REPORT:
                # main() creates or compares the derived report after validation.
                continue
            if not target.is_relative_to(ROOT) or not target.exists():
                raise ValueError(f"{page.relative_to(ROOT)} has a missing reference to {link}")


def summarize(rows, expected):
    if len(rows) != expected:
        raise ValueError(f"Expected {expected} checkboxes, got {len(rows)}")
    counts = Counter()
    for mark, _ in rows:
        if mark not in STATES:
            raise ValueError(f"Unknown completion mark [{mark}]")
        counts[STATES[mark]] += 1
    return {"total": expected, **{name: counts[name] for name in STATES.values()}}


def guard_coverage():
    ci = (ROOT / ".github/workflows/ci.yml").read_text()
    ai = (ROOT / "ai/pytest.ini").read_text()
    web = (ROOT / "frontend/vite.config.ts").read_text().split("thresholds: {", 1)[-1].split("}", 1)[0]
    rules = {
        "Pest": (ci, r"^\s*run: .*vendor/bin/pest --coverage --min=(\d+)\s*$", 65),
        "FastAPI": (ai, r"^addopts = --cov=app .*--cov-fail-under=(\d+)\s*$", 70),
    }
    for name, floor in {"lines": 60, "statements": 60, "branches": 55, "functions": 45}.items():
        rules[name] = web, rf"^\s*{name}:\s*(\d+),?\s*$", floor
    for name, (text, pattern, minimum) in rules.items():
        match = re.search(pattern, text, re.MULTILINE)
        if not match or int(match[1]) < minimum:
            raise ValueError(f"Missing or lower {name} coverage floor (minimum {minimum}%)")


def summarize_plan():
    text = GA.read_text()
    gates, sections = text.split("## W0 —", 1)
    work = ROW.findall(sections)
    expected = {f"W{i}-T{n:02}" for i, size in enumerate(SIZES) for n in range(1, size + 1)}
    expected |= {"W0-T03b", "W11-T02b"}
    tasks, blockers = {}, []
    for mark, label in work:
        match = TASK.fullmatch(label)
        if not match or match[1] not in expected or match[1] in tasks or mark not in STATES:
            raise ValueError(f"Invalid or duplicate work item: {label}")
        task_id, priority, _ = match.groups()
        if (priority == "OUT-OF-GA") != (mark == "-"):
            raise ValueError(f"Check deferral and priority of {task_id}")
        if mark != "x" and priority in ("P0", "P1"):
            blockers.append(task_id)
        tasks[task_id] = {"status": STATES[mark], "priority": priority}
    if missing := expected.difference(tasks):
        raise ValueError(f"Missing GA identifiers: {sorted(missing)}")
    return {
        "application_checklist": summarize(ROW.findall(PRODUCT.read_text()), 185),
        "ga_tasks": summarize(work, len(expected)),
        "ga_exit_criteria": summarize(ROW.findall(gates), 9),
        "incomplete_p0_p1": blockers,
        "tasks": tasks,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Refresh .planning/beta-milestones.json")
    args = parser.parse_args()
    check_links()
    guard_coverage()
    summary = summarize_plan()
    rendered = json.dumps(summary, indent=2) + "\n"
    if args.write:
        REPORT.write_text(rendered)
    elif not REPORT.is_file() or REPORT.read_text() != rendered:
        raise ValueError("Review the registers and run python3 scripts/check-milestones.py --write")
    for key, value in summary.items():
        if key != "tasks":
            print(key, json.dumps(value))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as exc:
        sys.exit(str(exc))
