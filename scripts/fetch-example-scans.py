#!/usr/bin/env python3
"""Download the example scans listed in backend/resources/imaging/example-scans.json.

Each series comes from The Cancer Imaging Archive over its public REST API and is
checked before it is kept: image count, identifiers and the de-identification flag.
Usage: fetch-example-scans.py <manifest> <output directory>
"""
from __future__ import annotations

import concurrent.futures
import io
import json
import re
import sys
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

import pydicom

API = "https://services.cancerimagingarchive.net/nbia-api/services/v1/getImage?"
UID = re.compile(r"[0-9]+(\.[0-9]+)*")


def check(data: bytes, scan: str, series: str) -> str:
    image = pydicom.dcmread(io.BytesIO(data), stop_before_pixels=True)
    if image.StudyInstanceUID != scan or image.SeriesInstanceUID != series:
        raise ValueError("an image belongs to another series")
    if image.get("PatientIdentityRemoved") != "YES":
        raise ValueError("an image is not marked as de-identified")
    if image.get("PatientBirthDate"):
        raise ValueError("an image has a birth date")
    if image.get("BurnedInAnnotation") == "YES":
        raise ValueError("an image has text burned into it")
    if str(image.get("PatientName", "")) not in ("", str(image.get("PatientID", ""))):
        raise ValueError("an image has a patient name")
    return str(image.SOPInstanceUID)


def fetch(scan: str, series: dict, target: Path) -> str:
    uid = series["uid"]
    if not (UID.fullmatch(uid) and UID.fullmatch(scan)):
        raise ValueError(f"invalid identifier {uid}")
    folder = target / scan / uid
    if folder.is_dir() and len(list(folder.glob("*.dcm"))) == series["images"]:
        return f"kept {series['description']}"
    query = urllib.parse.urlencode({"SeriesInstanceUID": uid})
    with urllib.request.urlopen(API + query, timeout=300) as response:
        archive = zipfile.ZipFile(io.BytesIO(response.read()))
    images: dict[str, bytes] = {}
    for name in archive.namelist():
        if name.lower().endswith(".dcm"):
            data = archive.read(name)
            images[check(data, scan, uid)] = data
    if len(images) != series["images"]:
        raise ValueError(f"{uid}: expected {series['images']} images, got {len(images)}")
    folder.mkdir(parents=True, exist_ok=True)
    # Named by the image's own identifier, never by a path from the archive.
    for sop, data in images.items():
        if not UID.fullmatch(sop):
            raise ValueError("invalid image identifier")
        (folder / f"{sop}.dcm").write_bytes(data)
    return f"{len(images)} images, {series['description']}"


def main() -> int:
    manifest, target = Path(sys.argv[1]), Path(sys.argv[2])
    jobs = [(e["scan"], s) for e in json.loads(manifest.read_text()) for s in e.get("series", [])]
    failed = 0
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        futures = {pool.submit(fetch, scan, s, target): (scan, s) for scan, s in jobs}
        for future in concurrent.futures.as_completed(futures):
            scan, series = futures[future]
            try:
                print(scan[-8:], future.result(), flush=True)
            except Exception as error:  # report every series before failing
                failed += 1
                print(f"FAILED {scan[-8:]} {series['description']}: {error}", file=sys.stderr, flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
