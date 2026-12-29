"""Optional evidence lookups through a local, short-lived BioMCP stdio server."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import tempfile
import time
import sysconfig
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from app.config import settings
from app.observability import evidence

logger = logging.getLogger(__name__)
_TIMEOUT_S = 20.0


@asynccontextmanager
async def evidence_session() -> AsyncIterator[ClientSession]:
    """No listener, case arguments on the command line, or persistent history."""
    with (
        tempfile.TemporaryDirectory(prefix="evidence-") as directory,
        open(os.devnull, "w") as errors,
    ):
        server = StdioServerParameters(
            command=os.path.join(sysconfig.get_path("scripts"), "biomcp-cli"),
            args=["serve"],
            cwd=directory,
            env={"HOME": directory, "XDG_CACHE_HOME": directory},
        )
        async with stdio_client(server, errlog=errors) as (read, write):
            async with ClientSession(read, write) as client:
                await client.initialize()
                yield client


async def _search(
    client: ClientSession, entity: str, parameters: dict[str, Any]
) -> list[dict[str, Any]]:
    started = time.monotonic()
    outcome = "error"
    try:
        reply = await asyncio.wait_for(
            client.call_tool(
                "call_tool",
                arguments={
                    "name": entity,
                    "arguments": {"action": "search", "search": parameters},
                },
            ),
            timeout=_TIMEOUT_S,
        )
        if reply.isError:
            return []
        payload = reply.structuredContent
        if payload is None:
            payload = json.loads(
                next(part.text for part in reply.content if part.type == "text")
            )
        if not isinstance(payload, dict) or not str(
            payload.get("schema", "")
        ).startswith(f"biomcp.{entity}-page/"):
            return []
        if payload.get("status") not in ("complete", "partial"):
            return []
        items = (payload.get("result") or {}).get("items", [])
        outcome = "ok"
        return [item for item in items if isinstance(item, dict)][: parameters["limit"]]
    except Exception as exc:
        # The query and the source's error body can carry clinical context.
        logger.warning(
            "Evidence source %s unavailable (%s)", entity, type(exc).__name__
        )
        return []
    finally:
        evidence.labels(source=entity, outcome=outcome).observe(
            time.monotonic() - started
        )


def _normalize(entity: str, record: dict[str, Any]) -> dict[str, str] | None:
    """Cite source identifiers only. Never trust a source-provided link."""
    if entity == "article":
        pmid = str(record.get("pmid", ""))
        if not re.fullmatch("[0-9]{1,12}", pmid):
            return None
        header = record.get("header")
        title = header.get("title") if isinstance(header, dict) else None
        label = f"PMID:{pmid}"
        url = f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/"
    elif entity == "trial":
        label = str(record.get("nct_id", ""))
        if not re.fullmatch("NCT[0-9]{8}", label):
            return None
        title = record.get("title") or record.get("official_title")
        url = f"https://clinicaltrials.gov/study/{label}"
    else:
        source = record.get("record")
        if not isinstance(source, dict):
            return None
        label = str(
            source.get("accession")
            or source.get("id")
            or source.get("variation_id")
            or ""
        )
        if not re.fullmatch(r"(VCV[0-9]{9,12}(\.[0-9]+)?|[0-9]{1,12})", label):
            return None
        title = record.get("label") or source.get("title")
        path = label if label.startswith("VCV") else "variation/" + label
        url = f"https://www.ncbi.nlm.nih.gov/clinvar/{path}/"
    return {
        "type": entity,
        "id": label,
        "title": title[:500] if isinstance(title, str) and title else label,
        "url": url,
    }


class BioMcpService:
    async def gather(
        self,
        genes: list[str],
        conditions: list[str],
        drugs: list[str],
        max_per_source: int = 5,
    ) -> dict[str, list[dict]]:
        """Resolve only returned source records. Each unavailable source stays empty."""
        result: dict[str, list[dict]] = {"articles": [], "trials": [], "variants": []}
        if not settings.biomcp_enabled or max_per_source < 1:
            return result
        limit = min(max_per_source, 20)
        symbols = [
            g
            for g in dict.fromkeys(genes)
            if g and re.fullmatch("[A-Z][A-Z0-9-]{1,14}", g)
        ][:2]
        diseases = [
            c
            for c in dict.fromkeys(conditions)
            if c and re.fullmatch(r"[\w ,()/.'-]{1,120}", c)
        ][:5]
        if not symbols and not diseases:
            return result
        article: dict[str, Any] = {"source": ["pubmed"], "limit": limit}
        if symbols:
            article["gene"] = symbols[0]
        if diseases:
            article["disease"] = diseases[0]
        queries = [("article", article)]
        if diseases:
            queries.append(
                ("trial", {"source": "ctgov", "condition": diseases, "limit": limit})
            )
        for symbol in symbols:
            queries.append(
                (
                    "variant",
                    {
                        "source": "clinvar",
                        "gene": symbol,
                        "classification": "pathogenic",
                        "limit": limit,
                    },
                )
            )

        try:
            async with asyncio.timeout(_TIMEOUT_S + 5), evidence_session() as client:
                pages = await asyncio.gather(
                    *(_search(client, name, args) for name, args in queries)
                )
                for (name, _), records in zip(queries, pages, strict=True):
                    group = result[name + "s"]
                    for record in records:
                        item = _normalize(name, record)
                        if (
                            item
                            and len(group) < limit
                            and all(existing["id"] != item["id"] for existing in group)
                        ):
                            group.append(item)
        except Exception as exc:
            logger.warning("Evidence service unavailable (%s)", type(exc).__name__)
        return result
