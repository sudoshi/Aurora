"""Exercise the assistant's real request and response boundary without a model."""

import httpx
import pytest

from app.config import settings

PATH = "/api/ai/abby/chat"


def test_chat_uses_the_last_ten_persisted_turns_and_labels_the_response(
    client, mock_ollama
):
    mock_ollama.return_value.json.return_value = {
        "message": {
            "content": 'Example\nSUGGESTIONS: ["One", 5, "Two", "Three", "Four"]'
        }
    }
    history = [{"role": "user", "content": f"Prior {i}"} for i in range(12)]
    response = client.post(
        PATH,
        json={
            "message": "Test message",
            "page_context": "cases",
            "history": history,
            "user_profile": {
                "name": "Reviewer",
                "roles": ["reviewer"],
                "research_profile": {
                    "interaction_preferences": [],
                    "expertise_domains": [],
                    "research_interests": ["Example"],
                },
            },
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["ai_status"] == "ok"
    assert body["evidence_grade"] == "llm_advisory"
    assert body["disclaimer"]
    assert body["reply"] == "Example"
    assert body["suggestions"] == ["One", "Two", "Three"]
    assert body["routing"]["model"] == settings.ollama_model
    messages = mock_ollama.await_args.kwargs["json"]["messages"]
    assert messages[0]["role"] == "system"
    assert messages[1:-1] == history[-10:]
    assert messages[-1] == {"role": "user", "content": "Test message"}


@pytest.mark.parametrize("answer", [None, "", " ", "SUGGESTIONS: []"])
def test_missing_output_is_unavailable(client, mock_ollama, answer):
    mock_ollama.return_value.json.return_value = {"message": {"content": answer}}
    response = client.post(PATH, json={"message": "Question"})
    assert response.status_code == 503
    assert "reply" not in response.json()


def test_provider_errors_do_not_reveal_transport_details(client, mock_ollama):
    mock_ollama.side_effect = httpx.ConnectError("Internal diagnostic text")
    response = client.post(PATH, json={"message": "Question"})
    assert response.status_code == 503
    assert "Internal diagnostic text" not in response.text


def test_no_conversation_state_leaks_between_calls(client, mock_ollama):
    mock_ollama.return_value.json.return_value = {"message": {"content": "Reply"}}
    for message in ["First turn", "New context"]:
        response = client.post(PATH, json={"message": message, "conversation_id": 1})
        assert response.status_code == 200
        assert len(mock_ollama.await_args.kwargs["json"]["messages"]) == 2


def test_invalid_history_and_max_lengths_are_checked_before_calling_model(
    client, mock_ollama
):
    for data in [
        {"history": [{"role": "system", "content": "Example"}]},
        {"message": "a" * 4001},
        {"page_context": "p" * 65},
    ]:
        assert (
            client.post(PATH, json={"message": "Question", **data}).status_code == 422
        )
    mock_ollama.assert_not_called()


def test_bundled_workflow_guidance_is_available_without_backend_mount():
    from app.routers.abby import _get_help_context

    for key in (
        "dashboard",
        "patient_profile",
        "patient_profiles",
        "cases",
        "case_detail",
        "sessions",
        "decisions",
        "imaging",
        "genomics",
        "rare_disease",
        "reanalysis",
        "copilot",
        "commons",
        "commons_ask_abby",
        "administration",
        "settings",
        "general",
    ):
        assert "FEATURE DOCUMENTATION:" in _get_help_context(key)
    assert _get_help_context("unrecognized") == ""
