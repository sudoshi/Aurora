"""Add DICOM files from a tar on standard input to the local Orthanc. Never deletes or replaces.

Runs inside the Orthanc container, which already has its own login in the environment:
  tar -C <directory> -c . | docker exec -i <orthanc> python3 -c "$(cat scripts/load-example-scans.py)"
"""
import base64
import collections
import json
import os
import sys
import tarfile
import urllib.request

login = base64.b64encode(f"{os.environ['ORTHANC_USER']}:{os.environ['ORTHANC_PASSWORD']}".encode()).decode()
counts: collections.Counter = collections.Counter()
archive = tarfile.open(fileobj=sys.stdin.buffer, mode="r|")
for member in archive:
    if not member.name.endswith(".dcm"):
        continue
    request = urllib.request.Request(
        "http://localhost:8042/instances",
        data=archive.extractfile(member).read(),
        headers={"Authorization": f"Basic {login}", "Content-Type": "application/dicom"},
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        counts[json.load(response)["Status"]] += 1
print(dict(counts))
