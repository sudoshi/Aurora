"""Query tools — agency executors for read-only case comparison and export operations.

Each function follows the standard tool executor signature::

    async def execute_*(api_client, params, auth_token) -> dict

Return value schema:

* Success (compare): ``{"success": True, "case_a": <dict>, "case_b": <dict>, "message": <str>}``
* Success (export): ``{"success": True, "entity": <dict>, "message": <str>}``
* Failure: ``{"success": False, "error": <str>}``
"""

from __future__ import annotations

import logging
from typing import Any

logger = logging.getLogger(__name__)


async def execute_compare_cases(
    api_client: Any,
    params: dict[str, Any],
    auth_token: str,
) -> dict[str, Any]:
    """Retrieve two clinical cases and return them for side-by-side comparison.

    Parameters
    ----------
    api_client:
        :class:`~app.agency.api_client.AgencyApiClient` instance.
    params:
        Expected keys:

        * ``case_a_id`` (int, required) — First clinical case ID.
        * ``case_b_id`` (int, required) — Second clinical case ID.
    auth_token:
        Sanctum Bearer token.

    Returns
    -------
    dict
        ``{"success": True, "case_a": <dict>, "case_b": <dict>, "message": <str>}``
        or ``{"success": False, "error": <str>}``.
    """
    case_a_id: int = params["case_a_id"]
    case_b_id: int = params["case_b_id"]

    result_a = await api_client.call(
        "GET",
        f"/cases/{case_a_id}",
        auth_token,
    )
    if not result_a.get("success"):
        return {
            "success": False,
            "error": result_a.get("error", f"Failed to fetch case {case_a_id}"),
        }

    result_b = await api_client.call(
        "GET",
        f"/cases/{case_b_id}",
        auth_token,
    )
    if not result_b.get("success"):
        return {
            "success": False,
            "error": result_b.get("error", f"Failed to fetch case {case_b_id}"),
        }

    return {
        "success": True,
        "case_a": result_a["data"],
        "case_b": result_b["data"],
        "message": (f"Compared clinical cases {case_a_id} and {case_b_id}"),
    }


async def execute_export_results(
    api_client: Any,
    params: dict[str, Any],
    auth_token: str,
) -> dict[str, Any]:
    """Return one case record as JSON, the only export Aurora offers.

    Parameters
    ----------
    api_client:
        :class:`~app.agency.api_client.AgencyApiClient` instance.
    params:
        Expected keys:

        * ``entity_type`` (str, required) — ``"cases"``.
        * ``entity_id`` (int, required) — ID of the entity to export.
        * ``format`` (str, optional) — ``"json"``.
    auth_token:
        Sanctum Bearer token.

    Returns
    -------
    dict
        ``{"success": True, "entity": <dict>, "message": <str>}``
        or ``{"success": False, "error": <str>}``.
    """
    entity_type: str = params["entity_type"]
    entity_id: int = params["entity_id"]
    export_format: str = params.get("format", "json")
    if entity_type != "cases" or export_format != "json":
        return {"success": False, "error": "Only cases can be exported, as JSON"}

    result = await api_client.call(
        "GET",
        f"/cases/{entity_id}",
        auth_token,
    )
    if not result.get("success"):
        return {
            "success": False,
            "error": result.get("error", f"Failed to export {entity_type}/{entity_id}"),
        }

    return {
        "success": True,
        "entity": result["data"],
        "message": (f"Exported {entity_type} {entity_id} as {export_format}"),
    }
