"""Low-cardinality metrics and a correlation ID across the Laravel/AI boundary."""

import json
import logging
import re
import time
from hmac import compare_digest
from uuid import uuid4

from fastapi import FastAPI, Request, Response
from prometheus_client import (
    CONTENT_TYPE_LATEST,
    CollectorRegistry,
    Histogram,
    generate_latest,
)

from app.config import settings

registry = CollectorRegistry()
duration = Histogram(
    "aurora_ai_duration_seconds",
    "AI HTTP latency grouped by status class.",
    ["status"],
    registry=registry,
    buckets=(0.05, 0.25, 1, 3, 5, 10, 30, 60, 120),
)
evidence = Histogram(
    "aurora_evidence_duration_seconds",
    "Evidence call latency by source and outcome.",
    ["source", "outcome"],
    registry=registry,
    buckets=(0.1, 0.5, 1, 3, 5, 10, 20, 30),
)
access = logging.getLogger("aurora.access")
access.setLevel(logging.INFO)
access.propagate = False
if not access.handlers:
    access.addHandler(logging.StreamHandler())


def install(app: FastAPI) -> None:
    @app.middleware("http")
    async def instrument(request: Request, call_next) -> Response:
        incoming = request.headers.get("X-Request-Id", "")
        trace_id = (
            incoming if re.fullmatch("[A-Za-z0-9._-]{1,64}", incoming) else str(uuid4())
        )
        started = time.monotonic()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["X-Request-Id"] = trace_id
            return response
        finally:
            if request.url.path not in ("/internal/metrics", "/api/ai/health"):
                seconds = time.monotonic() - started
                duration.labels(status=f"{status // 100}xx").observe(seconds)
                access.info(
                    json.dumps(
                        {
                            "service": "ai",
                            "request_id": trace_id,
                            "status": status,
                            "duration_ms": round(seconds * 1000, 2),
                        }
                    )
                )

    @app.get("/internal/metrics", include_in_schema=False)
    async def metrics(request: Request) -> Response:
        if not settings.metrics_token:
            return Response(status_code=404)
        expected = "Bearer " + settings.metrics_token
        if not compare_digest(
            request.headers.get("Authorization", "").encode(), expected.encode()
        ):
            return Response(status_code=403)
        return Response(
            generate_latest(registry), headers={"Content-Type": CONTENT_TYPE_LATEST}
        )
