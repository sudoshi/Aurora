"""Gemini transport: request shape, limits, failures and what never leaves."""

import json

import httpx
import pytest
from pydantic import SecretStr, ValidationError

from app.config import Settings, settings
from app.services import gemini

KEY = "fictional-gemini-credential"
ROOM = {"requests": 0, "tokens": 0, "request_limit": 5, "token_limit": 100}
ASK = [{"role": "user", "content": "Question"}]


def answer(text="Answer", finish="STOP", **extra):
    return {
        "candidates": [
            {
                "content": {
                    "parts": [{"text": "hidden", "thought": True}, {"text": text}]
                },
                "finishReason": finish,
            }
        ],
        "usageMetadata": {
            "promptTokenCount": 7,
            "candidatesTokenCount": 3,
            "thoughtsTokenCount": 2,
        },
        **extra,
    }


@pytest.fixture
def google(monkeypatch):
    """A connected provider that replies from a list and records each call."""
    state = {"replies": [], "sent": [], "recorded": [], "used": dict(ROOM)}

    async def handler(request: httpx.Request) -> httpx.Response:
        state["sent"].append(request)
        reply = state["replies"].pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply

    async def no_wait(_seconds):
        return None

    monkeypatch.setattr(settings, "gemini_api_key", SecretStr(KEY))
    monkeypatch.setattr(settings, "gemini_model", "gemini-test")
    monkeypatch.setattr(
        gemini,
        "_http",
        lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)),
    )
    monkeypatch.setattr(gemini, "usage_today", lambda: state["used"])
    monkeypatch.setattr(
        gemini, "_record", lambda status, usage, _s: state["recorded"].append(status)
    )
    monkeypatch.setattr(gemini.asyncio, "sleep", no_wait)
    return state


async def test_answer_excludes_thinking_and_the_key_stays_in_the_header(google):
    google["replies"] = [httpx.Response(200, json=answer())]
    history = [{"role": "assistant", "content": "Before"}, *ASK]
    assert await gemini.generate(history, system="Rules", json_mode=True) == "Answer"
    request = google["sent"][0]
    body = json.loads(request.content)
    assert [turn["role"] for turn in body["contents"]] == ["model", "user"]
    assert body["systemInstruction"]["parts"][0]["text"] == "Rules"
    assert body["generationConfig"]["responseMimeType"] == "application/json"
    assert request.headers["x-goog-api-key"] == KEY
    assert KEY not in str(request.url) and KEY not in request.content.decode()
    assert google["recorded"] == ["ok"]


@pytest.mark.parametrize("finish", ["MAX_TOKENS", "SAFETY", None])
async def test_a_cut_off_answer_is_never_returned(google, finish):
    google["replies"] = [httpx.Response(200, json=answer("Give 5", finish))]
    with pytest.raises(gemini.GeminiError):
        await gemini.generate(ASK)


async def test_retries_an_outage_once_but_not_a_quota(google):
    google["replies"] = [httpx.Response(503), httpx.Response(200, json=answer())]
    assert await gemini.generate(ASK) == "Answer"
    google["replies"] = [httpx.Response(429, text=KEY)]
    with pytest.raises(gemini.GeminiError) as error:
        await gemini.generate(ASK)
    assert error.value.reason == "quota" and KEY not in str(error.value)
    assert len(google["sent"]) == 3
    assert google["recorded"] == ["ok", "http_429"]


@pytest.mark.parametrize("used", [{"requests": 5}, {"tokens": 100}])
async def test_the_daily_limit_stops_calls(google, used):
    google["used"] = ROOM | used
    with pytest.raises(gemini.GeminiError):
        await gemini.generate(ASK)
    assert google["sent"] == []


async def test_no_call_is_made_when_usage_cannot_be_read(google, monkeypatch):
    def broken():
        raise RuntimeError("database")

    monkeypatch.setattr(gemini, "usage_today", broken)
    with pytest.raises(gemini.GeminiError):
        await gemini.generate(ASK)
    assert google["sent"] == []


async def test_network_failures_become_one_error_type(google):
    google["replies"] = [httpx.ReadTimeout("slow"), httpx.ConnectError("down")]
    for reason in ("timeout", "unreachable"):
        with pytest.raises(gemini.GeminiError) as error:
            await gemini.generate(ASK)
        assert error.value.reason == reason


def _events(*items):
    lines = "".join(f"data: {json.dumps(item)}\r\n\r\n" for item in items)
    return httpx.Response(200, text=lines)


def test_streaming_sends_pieces_and_reports_a_cut(client, google):
    google["replies"] = [
        _events(answer("One ", None), answer("two", "STOP")),
        _events(answer("Half", "MAX_TOKENS")),
    ]
    path = "/api/ai/abby/chat/stream"
    whole = client.post(path, json={"message": "Hello"}).text
    assert '"One "' in whole and '"two"' in whole and "error" not in whole
    assert "error" in client.post(path, json={"message": "Hello"}).text


def test_chat_names_the_model_but_not_the_person_asking(client, google):
    google["replies"] = [httpx.Response(200, json=answer("Reply"))]
    body = client.post(
        "/api/ai/abby/chat",
        json={
            "message": "Hello",
            "user_profile": {"name": "Tester Realname", "roles": ["admin"]},
        },
    ).json()
    assert body["reply"] == "Reply" and body["routing"]["model"] == "gemini-test"
    assert "Realname" not in google["sent"][0].content.decode()


def test_chat_is_unavailable_when_google_refuses(client, google):
    google["replies"] = [httpx.Response(400, text="private detail")]
    response = client.post("/api/ai/abby/chat", json={"message": "Hello"})
    assert response.status_code == 503 and "private" not in response.text


def test_a_key_needs_a_synthetic_site():
    with pytest.raises(ValidationError):
        Settings(_env_file=None, gemini_api_key=KEY, synthetic_data_only=False)
    config = Settings(_env_file=None, gemini_api_key=KEY, synthetic_data_only=True)
    assert KEY not in repr(config)


def test_health_and_usage(client, google):
    assert client.get("/api/ai/health").json()["llm"] == {
        "provider": "gemini",
        "model": "gemini-test",
        "status": "ok",
    }
    assert client.get("/api/ai/usage").json()["request_limit"] == 5


def test_draft_without_evidence_drops_remembered_guidelines(
    client, google, monkeypatch
):
    from app.routers import decisions

    class NoEvidence:
        async def gather(self, **_kw):
            return {"articles": [], "trials": [], "variants": []}

    monkeypatch.setattr(decisions, "_fetch_clinical_context", lambda _id: {})
    monkeypatch.setattr(decisions, "_fetch_patient_genes", lambda _id: [])
    monkeypatch.setattr(decisions, "BioMcpService", NoEvidence)
    draft = {
        "recommendation": "Discuss",
        "confidence": 7,
        "guideline_references": ["Remembered"],
    }
    google["replies"] = [
        httpx.Response(200, json=answer(json.dumps(draft))),
        httpx.Response(200, json=answer("{}")),
    ]
    ask = {"case_id": 1, "patient_id": 1}
    body = client.post("/api/ai/abby/draft-decision", json=ask).json()
    assert body["guideline_references"] == [] and body["sources"] == []
    assert body["confidence"] == 1.0 and body["model"] == "gemini-test"
    # An empty draft is a failure, not an empty recommendation.
    assert client.post("/api/ai/abby/draft-decision", json=ask).status_code == 502
