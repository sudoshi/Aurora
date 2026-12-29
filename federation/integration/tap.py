"""Forward requests to TAP_TARGET unchanged and record both bodies, one JSON line each."""

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx

TARGET = os.environ["TAP_TARGET"]
RECORD = Path("/run/federation/wire.jsonl")


class Tap(BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        # Bytes are passed through as received, because each message is signed.
        body = self.rfile.read(int(self.headers["Content-Length"]))
        reply = httpx.post(
            TARGET + self.path,
            content=body,
            headers={"Content-Type": "application/json"},
            timeout=30,
            trust_env=False,
        )
        entry = {
            "path": self.path,
            "headers": dict(self.headers),
            "request": body.decode(),
            "status": reply.status_code,
            "response": reply.text,
        }
        with RECORD.open("a") as record:
            record.write(json.dumps(entry) + "\n")
        self.send_response(reply.status_code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(reply.content)))
        self.end_headers()
        self.wfile.write(reply.content)


if __name__ == "__main__":
    RECORD.touch()
    ThreadingHTTPServer(("0.0.0.0", 8200), Tap).serve_forever()
