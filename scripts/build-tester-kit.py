#!/usr/bin/env python3
"""Render a standalone, data-free beta worksheet from the maintained walkthrough."""

import argparse
from base64 import b64encode
from html import escape
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent
TESTING = ROOT / "docs/testing"
DEST = TESTING / "Aurora-Beta.html"
CHOICES = ("Untested", "Pass", "Issue", "Blocked")


def line(text):
    clean = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    formatted = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", escape(clean))
    return re.sub(r"`([^`]+)`", r"<code>\1</code>", formatted)


def render():
    markup = (TESTING / "beta.md").read_text()
    fixture = (TESTING / "fixtures/review-example.vcf").read_bytes()
    rows = re.findall(r"^\| (\d+)\. ([^|]+) \| ([^|]+) \| ([^|]+) \|$", markup, re.M)
    if [int(row[0]) for row in rows] != list(range(1, 13)):
        raise ValueError("Expected the twelve numbered walkthrough items in order")
    examples = re.findall(r"^\*\*([^*]+)\*\* (.*)$", markup, re.M)
    exercises = dict(examples)
    upload = line(exercises["Review an upload."]).replace("Save review-example.vcf", "Download the sample")
    lookup = line(exercises["Capture an example phenotype."])
    fields = []
    for number, title, action, outcome in rows:
        options = "".join(f"<option>{choice}</option>" for choice in CHOICES)
        if number == "8":
            action = "Use review-example.vcf from this worksheet. Leave the build unknown, enter an unmatched fictional sample label and inspect the result."
            outcome = "The review notice and one skipped row are still visible after reopening the upload."
        fields.append(f"""
          <li>
            <div class="number" aria-hidden="true">{int(number):02}</div>
            <div class="task">
              <h3 id="step-{number}">{escape(title)}</h3>
              <p>{line(action)}</p>
              <p class="expect"><b>Check</b> {line(outcome)}</p>
            </div>
            <div class="result">
              <label id="label-{number}" for="result-{number}">Result</label>
              <select id="result-{number}" aria-labelledby="step-{number} label-{number}" data-state="Untested">
                {options}
              </select>
            </div>
          </li>""")
    source = (TESTING / "worksheet.template.html").read_text()
    return (source.replace("{{LOGO}}", b64encode((ROOT / "backend/public/image/aurora.svg").read_bytes()).decode())
            .replace("{{SAMPLE}}", b64encode(fixture).decode())
            .replace("{{UPLOAD}}", upload).replace("{{LOOKUP}}", lookup)
            .replace("{{TASKS}}", "".join(fields)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    page = render()
    if args.check:
        if not DEST.is_file() or DEST.read_text() != page:
            raise SystemExit("Update the worksheet with python3 scripts/build-tester-kit.py")
    else:
        DEST.write_text(page)
    print("Verified", DEST.name)
