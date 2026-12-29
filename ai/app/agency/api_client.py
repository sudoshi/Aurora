"""Agency API client — authenticated async HTTP client for Aurora Laravel API calls.

Makes Bearer-token-authenticated requests to the Aurora Laravel API on behalf of
users.  All paths are rooted under ``/api/`` so callers pass short paths
such as ``/cases`` rather than the full URL.
"""

from __future__ import annotations

import logging
import re
from typing import Any, Optional

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

_DEFAULT_TIMEOUT = 30.0

# Plain names and ids only, so a value cannot redirect a call to another endpoint.
_SAFE_PATH = re.compile(r"/?[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*")


def _failure(status: int, error: str) -> dict[str, Any]:
    return {"success": False, "status": status, "error": error}


class AgencyApiClient:
    """Async HTTP client for Aurora Laravel API calls made by the agency module.

    Parameters
    ----------
    base_url:
        Root URL of the Aurora Laravel application
        (e.g. ``https://aurora.acumenus.net``).
        Defaults to ``settings.agency_api_base_url``. If blank, every call
        fails without sending anything.
    """

    def __init__(self, base_url: Optional[str] = None) -> None:
        self._base_url = (
            settings.agency_api_base_url if base_url is None else base_url
        ).rstrip("/")

    def _build_url(self, path: str) -> str:
        """Resolve a short path to a full ``/api/`` URL."""
        path = path.lstrip("/")
        return f"{self._base_url}/api/{path}"

    async def call(
        self,
        method: str,
        path: str,
        auth_token: str,
        data: Optional[dict[str, Any]] = None,
        params: Optional[dict[str, Any]] = None,
        timeout: float = _DEFAULT_TIMEOUT,
    ) -> dict[str, Any]:
        """Execute an authenticated API call against the Aurora Laravel backend.

        Parameters
        ----------
        method:
            HTTP verb (``GET``, ``POST``, ``PUT``, ``PATCH``, ``DELETE``).
        path:
            API path relative to ``/api/`` (leading slash optional),
            e.g. ``cases`` or ``/cases/42``.
        auth_token:
            Sanctum Bearer token for the acting user.
        data:
            Request body serialised as JSON.  Ignored for ``GET``/``DELETE``
            unless the caller explicitly passes it (forwarded as JSON body).
        params:
            Query string values.
        timeout:
            Request timeout in seconds.

        Returns
        -------
        dict
            ``{"success": True, "status": <int>, "data": <payload>}`` on a
            2xx JSON response, where ``data`` is the content of Aurora's
            ``{success, message, data}`` envelope, or
            ``{"success": False, "status": <int>, "error": <message>}`` on any
            other response, a network error, a missing base URL or an unsafe path.
        """
        if not self._base_url:
            return _failure(0, "Agency API address is not configured")
        if not _SAFE_PATH.fullmatch(path):
            return _failure(0, "Unsafe API path refused")

        url = self._build_url(path)
        headers = {
            "Authorization": f"Bearer {auth_token}",
            "Accept": "application/json",
            "Content-Type": "application/json",
        }
        method = method.upper()

        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.request(
                    method,
                    url,
                    headers=headers,
                    json=data,
                    params=params,
                )

            if response.is_success:
                payload = None
                if response.content:
                    try:
                        payload = response.json()
                    except ValueError:
                        # For example a login page: not proof that the call worked.
                        return _failure(
                            response.status_code, "Aurora did not return JSON"
                        )
                if isinstance(payload, dict) and "success" in payload:
                    if payload["success"] is not True:
                        return _failure(
                            response.status_code,
                            payload.get("message") or "Aurora reported a failure",
                        )
                    payload = payload.get("data")
                return {
                    "success": True,
                    "status": response.status_code,
                    "data": payload,
                }

            # Non-2xx — extract error detail when available
            try:
                error_body = response.json()
                error_msg = error_body.get("message") or str(error_body)
            except Exception:
                error_msg = response.text or f"HTTP {response.status_code}"

            logger.warning(
                "Agency API call failed: %s %s -> %d: %s",
                method,
                url,
                response.status_code,
                error_msg,
            )
            return {
                "success": False,
                "status": response.status_code,
                "error": error_msg,
            }

        except httpx.TimeoutException:
            logger.error(
                "Agency API timeout: %s %s (timeout=%.1fs)", method, url, timeout
            )
            return {
                "success": False,
                "status": 0,
                "error": f"Request timed out after {timeout}s",
            }

        except Exception as exc:
            logger.exception("Agency API unexpected error: %s %s", method, url)
            return {"success": False, "status": 0, "error": str(exc)}
