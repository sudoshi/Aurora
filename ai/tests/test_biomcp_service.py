"""Test evidence contracts with the installed, local CLI. No network searches."""

import json
from contextlib import asynccontextmanager
from types import SimpleNamespace

import jsonschema
import pytest

import app.services.biomcp_service as mod
from app.services.biomcp_service import BioMcpService, evidence_session


class Sources:
    def __init__(self):
        self.called = []
        self.fail = ""
        self.items = {
            "article": [
                {"pmid": str(i), "header": {"title": f"Test {i}"}}
                for i in range(100, 110)
            ],
            "trial": [
                {
                    "nct_id": "NCT12345678",
                    "title": "Synthetic record",
                    "url": "https://untrusted.example/",
                }
            ],
            "variant": [{"label": "Demo", "record": {"accession": "VCV000000001"}}],
        }

    async def call_tool(self, tool, arguments):
        assert tool == "call_tool"
        self.called.append(arguments)
        entity = arguments["name"]
        if self.fail == entity:
            raise RuntimeError("private failure detail")
        payload = {
            "schema": f"biomcp.{entity}-page/1",
            "status": "complete",
            "result": {"items": self.items[entity]},
        }
        return SimpleNamespace(
            isError=False,
            structuredContent=payload if entity == "trial" else None,
            content=[SimpleNamespace(type="text", text=json.dumps(payload))],
        )


@pytest.fixture()
def sources(monkeypatch):
    client = Sources()

    @asynccontextmanager
    async def session():
        yield client

    monkeypatch.setattr(mod, "evidence_session", session)
    monkeypatch.setattr(mod.settings, "biomcp_enabled", True)
    return client


async def test_gather_normalizes_all_sources_and_checks_installed_schemas(sources):
    result = await BioMcpService().gather(
        genes=["TEST"], conditions=["Synthetic"], drugs=["omitted"]
    )
    assert set(result) == {"articles", "trials", "variants"}
    art = result["articles"][0]
    assert art == {
        "type": "article",
        "title": "Test 100",
        "id": "PMID:100",
        "url": "https://pubmed.ncbi.nlm.nih.gov/100/",
    }
    trial = result["trials"][0]
    assert (
        trial["type"] == "trial"
        and trial["url"] == "https://clinicaltrials.gov/study/NCT12345678"
    )
    assert result["variants"][0]["id"] == "VCV000000001"
    assert "omitted" not in json.dumps(sources.called)

    # The executable is asked for its local tool definitions only. Compare the
    # actual emitted inputs to those schemas without calling evidence providers.
    async with evidence_session() as client:
        for call in sources.called:
            response = await client.call_tool(
                "search_tools", arguments={"name": call["name"]}
            )
            schema = json.loads(response.content[0].text)["tools"][0]["inputSchema"]
            jsonschema.validate(call["arguments"], schema)


async def test_failing_source_degrades_independently(sources, caplog):
    sources.fail = "trial"
    result = await BioMcpService().gather(
        genes=["TEST"], conditions=["Synthetic"], drugs=[]
    )
    assert result["trials"] == []
    assert result["articles"] and result["variants"]
    assert "private failure detail" not in caplog.text


async def test_disabled_calls_nothing(sources, monkeypatch):
    monkeypatch.setattr(mod.settings, "biomcp_enabled", False)
    result = await BioMcpService().gather(
        genes=["TEST"], conditions=["Synthetic"], drugs=[]
    )
    assert result == {"articles": [], "trials": [], "variants": []}
    assert sources.called == []


async def test_respects_max_per_source_and_deduplicates(sources):
    result = await BioMcpService().gather(
        genes=["GENE1", "GENE2"], conditions=[], drugs=[], max_per_source=3
    )
    assert len(result["articles"]) == 3
    assert len(result["variants"]) == 1


async def test_unknown_identifiers_are_never_cited(sources):
    sources.items = {
        "article": [{"pmid": "free text"}],
        "trial": [{"nct_id": "other"}],
        "variant": [{"record": {"id": "?"}}],
    }
    assert await BioMcpService().gather(
        genes=["TEST"], conditions=["Example"], drugs=[]
    ) == {"articles": [], "trials": [], "variants": []}
