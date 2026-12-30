"""Only the local application can invoke patient-data and model operations."""

from secrets import compare_digest

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

from app.config import settings
from app.services.gemini import caller


def install(app: FastAPI) -> None:
    @app.middleware("http")
    async def require_application(request: Request, call_next) -> Response:
        # The liveness probe carries no patient data. Metrics have a separate token.
        if request.url.path in {"/api/ai/health", "/internal/metrics"}:
            return await call_next(request)

        token = settings.ai_service_token.get_secret_value().strip()
        if len(token) < 32:
            return JSONResponse(
                status_code=503, content={"detail": "Service unavailable"}
            )
        expected = ("Bearer " + token).encode()
        if not compare_digest(
            request.headers.get("Authorization", "").encode(), expected
        ):
            return JSONResponse(
                status_code=401,
                content={"detail": "Service authentication required"},
                headers={"WWW-Authenticate": "Bearer"},
            )
        user = request.headers.get("X-User-Id", "")
        caller.set(
            (
                request.url.path.removeprefix("/api/ai/"),
                int(user) if user.isascii() and user.isdigit() else None,
            )
        )
        return await call_next(request)
