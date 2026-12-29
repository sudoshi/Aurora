"""Tests for Abby's memory, knowledge and institutional modules.

All data is synthetic. Portable SQL runs on in-memory SQLite. PostgreSQL-only SQL goes to
a recording fake, which checks parameters but cannot prove that PostgreSQL accepts it.
"""

from __future__ import annotations

import json
import traceback
from collections.abc import Callable
from datetime import date
from typing import Any

import pytest
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.institutional.faq_promoter import FAQPromoter
from app.institutional.knowledge_capture import KnowledgeCapture
from app.institutional.knowledge_surfacing import KnowledgeSurfacer
from app.institutional.sharing import SharingNotApproved
from app.knowledge.data_profile import DataProfileService
from app.knowledge.graph_service import KnowledgeGraphService
from app.memory.context_assembler import ContextAssembler, ContextPiece, ContextTier
from app.memory.conversation_store import ConversationStore
from app.memory.intent_stack import IntentStack
from app.memory.profile_learner import ProfileLearner, UserProfile
from app.memory.scratch_pad import ScratchPad
from app.memory.store_errors import StoreUnavailable
from app.memory.summarizer import ConversationSummarizer, SummaryMessage


# ── Fakes at the I/O boundary ────────────────────────────────────────────────


class FakeRow(dict[str, Any]):
    """A row readable by position, by name and through ``_mapping``."""

    @property
    def _mapping(self) -> dict[str, Any]:
        return self

    def __getitem__(self, key: Any) -> Any:
        return (
            list(self.values())[key]
            if isinstance(key, int)
            else super().__getitem__(key)
        )


class FakeResult:
    def __init__(self, rows: list[FakeRow]) -> None:
        self._rows = rows

    def __iter__(self) -> Any:
        return iter(self._rows)

    def fetchall(self) -> list[FakeRow]:
        return self._rows

    def fetchone(self) -> FakeRow | None:
        return self._rows[0] if self._rows else None


class RecordingEngine:
    """Answers each statement with the next prepared result and records what was sent."""

    def __init__(
        self, *results: list[dict[str, Any]], error: Exception | None = None
    ) -> None:
        self._results = list(results)
        self._error = error
        self.calls: list[tuple[Any, dict[str, Any]]] = []
        self.commits = 0

    def connect(self) -> RecordingEngine:
        return self

    def __enter__(self) -> RecordingEngine:
        return self

    def __exit__(self, *_: object) -> None:
        return None

    def execute(
        self, statement: Any, params: dict[str, Any] | None = None
    ) -> FakeResult:
        if self._error:
            raise self._error
        self.calls.append((statement, params or {}))
        rows = self._results.pop(0) if self._results else []
        return FakeResult([FakeRow(row) for row in rows])

    def commit(self) -> None:
        self.commits += 1

    @property
    def params(self) -> dict[str, Any]:
        return self.calls[-1][1]

    @property
    def sql(self) -> str:
        return " ".join(str(self.calls[-1][0]).split())

    def unbound(self) -> set[str]:
        """Parameters passed to a statement that SQLAlchemy does not see in it."""
        return {
            name
            for statement, params in self.calls
            for name in set(params) - set(statement.compile().params)
        }


DOWN = RecordingEngine(error=OSError("database down"))


class FakeRedis:
    """Only what the graph cache uses, with a clock the test can move."""

    def __init__(self) -> None:
        self.now = 0
        self.values: dict[str, tuple[int, str]] = {}

    def get(self, key: str) -> str | None:
        expires, value = self.values.get(key, (0, ""))
        return value if expires > self.now else None

    def setex(self, key: str, ttl: int, value: str) -> None:
        self.values[key] = (self.now + ttl, value)


class BrokenRedis:
    def get(self, key: str) -> str:
        raise ConnectionError("cache down")

    def setex(self, key: str, ttl: int, value: str) -> None:
        raise ConnectionError("cache down")


class FakeEmbedder:
    """``encode`` takes one text or a list, like sentence-transformers."""

    def __init__(self) -> None:
        self.seen: list[Any] = []

    def encode(self, value: str | list[str]) -> Any:
        self.seen.append(value)
        return [0.5, -1.0] if isinstance(value, str) else [[0.5, -1.0] for _ in value]


class BrokenEmbedder:
    def encode(self, value: Any) -> Any:
        raise RuntimeError("model not loaded")


_test_engines: list[Engine] = []


@pytest.fixture(autouse=True)
def dispose_databases():
    yield
    while _test_engines:
        _test_engines.pop().dispose()


def sqlite_engine(schema: str) -> Engine:
    engine = create_engine("sqlite://", poolclass=StaticPool)
    _test_engines.append(engine)
    with engine.connect() as conn:
        conn.execute(text(f"ATTACH ':memory:' AS {schema}"))
    return engine


def count_queries(engine: Engine) -> list[str]:
    seen: list[str] = []
    event.listen(engine, "before_cursor_execute", lambda *args: seen.append(args[2]))
    return seen


# ── Context assembly ─────────────────────────────────────────────────────────


def piece(
    content: str, tier: ContextTier, relevance: float, tokens: int, safety: bool = False
) -> ContextPiece:
    return ContextPiece(tier, content, relevance, tokens, is_safety_critical=safety)


def contents(pieces: list[ContextPiece]) -> list[str]:
    return [p.content for p in pieces]


def test_assembly_prefers_relevant_pieces_and_fills_the_exact_budget() -> None:
    pieces = [
        piece("weak", ContextTier.PAGE, 0.1, 40),
        piece("strong", ContextTier.PAGE, 0.9, 60),
        piece("too big", ContextTier.PAGE, 0.8, 50),
        piece("fits", ContextTier.PAGE, 0.5, 40),
    ]
    assert contents(ContextAssembler(total_budget=100).assemble(pieces)) == [
        "strong",
        "fits",
    ]


def test_assembly_limits_each_tier_separately() -> None:
    assembler = ContextAssembler(
        total_budget=1000, tier_budgets={ContextTier.LIVE: 100}
    )
    pieces = [
        piece("live 1", ContextTier.LIVE, 0.9, 80),
        piece("live 2", ContextTier.LIVE, 0.8, 21),
        piece("live 3", ContextTier.LIVE, 0.7, 20),
        piece("page", ContextTier.PAGE, 0.1, 500),
    ]
    assert contents(assembler.assemble(pieces)) == ["page", "live 1", "live 3"]


def test_safety_pieces_are_always_kept_and_reduce_the_budget_for_others() -> None:
    allergy = piece("allergy", ContextTier.LIVE, 0.0, 150, safety=True)
    page = piece("page", ContextTier.PAGE, 1.0, 60)
    assert contents(ContextAssembler(total_budget=200).assemble([page, allergy])) == [
        "allergy"
    ]
    assert contents(ContextAssembler(total_budget=210).assemble([page, allergy])) == [
        "page",
        "allergy",
    ]
    assert contents(ContextAssembler(total_budget=10).assemble([page, allergy])) == [
        "allergy"
    ]


def test_prompt_groups_pieces_under_ordered_headings() -> None:
    assembler = ContextAssembler(total_budget=100)
    selected = assembler.assemble(
        [
            piece("shared tip", ContextTier.INSTITUTIONAL, 0.9, 1),
            piece("second", ContextTier.WORKING, 0.2, 1),
            piece("first", ContextTier.WORKING, 0.8, 1),
        ]
    )
    assert assembler.format_prompt(selected) == (
        "## Working Memory\nfirst\nsecond\n\n## Institutional Knowledge\nshared tip\n"
    )
    assert assembler.assemble([]) == []
    assert assembler.format_prompt([]) == ""


def test_model_profiles_have_their_own_budgets() -> None:
    fact = piece("fact", ContextTier.SEMANTIC, 1.0, 601)
    assert ContextAssembler.for_model("medgemma").assemble([fact]) == []
    assert ContextAssembler.for_model("claude").assemble([fact]) == [fact]
    with pytest.raises(ValueError, match="Unknown model profile: other"):
        ContextAssembler.for_model("other")


# ── Intent stack ─────────────────────────────────────────────────────────────


def test_topics_expire_only_after_the_allowed_idle_turns() -> None:
    stack = IntentStack(expiry_turns=5)
    stack.push("staging", 1)
    stack.push("trials", 2)
    stack.prune(6)
    assert len(stack) == 2
    stack.prune(7)
    assert [e.topic for e in stack.entries] == ["trials"]
    stack.prune(8)
    assert stack.current_topic() is None
    assert stack.get_context_string() == ""


def test_refreshing_a_topic_delays_its_expiry() -> None:
    stack = IntentStack(expiry_turns=5)
    stack.push("staging", 1)
    assert stack.refresh("staging", 9) is True
    assert stack.refresh("unknown", 9) is False
    stack.prune(14)
    assert (stack.entries[0].first_turn, stack.entries[0].last_active_turn) == (1, 9)


def test_refreshing_a_topic_makes_it_current() -> None:
    stack = IntentStack()
    stack.push("staging", 1)
    stack.push("trials", 2)
    stack.refresh("staging", 3)
    assert stack.current_topic() == "staging"


def test_pushing_a_known_topic_does_not_duplicate_it() -> None:
    stack = IntentStack()
    stack.push("staging", 1)
    stack.push("staging", 4)
    assert len(stack) == 1
    assert stack.entries[0].last_active_turn == 4


def test_full_stack_drops_the_oldest_topic_and_survives_serialization() -> None:
    stack = IntentStack(max_depth=2, expiry_turns=4)
    for turn, topic in enumerate(["a", "b", "c"], start=1):
        stack.push(topic, turn)
    assert stack.get_context_string() == "Active conversation topics: b, c"
    restored = IntentStack.from_dict(json.loads(json.dumps(stack.to_dict())))
    assert restored.to_dict() == stack.to_dict()
    restored.clear_and_set("d", 9)
    assert restored.current_topic() == "d"
    assert len(restored) == 1
    assert len(stack) == 2


def test_returning_to_a_topic_makes_it_current() -> None:
    stack = IntentStack()
    stack.push("staging", 1)
    stack.push("trials", 2)
    stack.push("staging", 3)
    assert stack.current_topic() == "staging"


def test_full_stack_keeps_the_most_recently_used_topic() -> None:
    stack = IntentStack(max_depth=2)
    stack.push("staging", 1)
    stack.push("trials", 2)
    stack.refresh("staging", 8)
    stack.push("consent", 9)
    assert [e.topic for e in stack.entries] == ["staging", "consent"]


# ── Scratch pad ──────────────────────────────────────────────────────────────


def test_scratch_pad_versions_and_restores_artifacts() -> None:
    pad = ScratchPad()
    assert (pad.get("sql"), pad.get_version("sql"), pad.get_context_string()) == (
        None,
        0,
        "",
    )
    pad.store("sql", "SELECT 1")
    pad.store("sql", "SELECT 2")
    pad.store("note", "check dates")
    restored = ScratchPad.from_dict(json.loads(json.dumps(pad.to_dict())))
    assert restored.list_keys() == ["sql", "note"]
    assert (restored.get("sql"), restored.get_version("sql")) == ("SELECT 2", 2)
    assert restored.get_context_string() == (
        "Working scratch pad:\n[sql v2]: SELECT 2\n[note v1]: check dates"
    )
    # (3 + 8 + 20) + (4 + 11 + 20) = 66 characters
    assert restored.estimated_tokens() == 16
    restored.clear()
    assert restored.list_keys() == []
    assert ScratchPad.from_dict({}).list_keys() == []


# ── Summarizer ───────────────────────────────────────────────────────────────


@pytest.mark.parametrize("ratio", [0.0, 1.0, -0.1])
def test_summarizer_rejects_impossible_thresholds(ratio: float) -> None:
    with pytest.raises(ValueError, match="threshold_ratio"):
        ConversationSummarizer(threshold_ratio=ratio)


def test_summarizer_rejects_a_tiny_window() -> None:
    with pytest.raises(ValueError, match="context_window"):
        ConversationSummarizer(context_window=99)
    assert ConversationSummarizer(context_window=100).context_window == 100


def test_summarizing_starts_exactly_at_the_threshold() -> None:
    summarizer = ConversationSummarizer(threshold_ratio=0.5, context_window=200)
    # Each message counts its characters plus 4.
    assert summarizer.should_summarize([{"role": "user", "content": "x" * 95}]) is False
    assert summarizer.should_summarize([{"role": "user", "content": "x" * 96}]) is True
    assert (
        summarizer.estimate_tokens(
            [{"role": "user", "content": None}, {"role": "user"}]
        )
        == 8
    )


def test_split_keeps_recent_turns_and_loses_nothing() -> None:
    messages = [{"role": "user", "content": str(i)} for i in range(6)]
    summarizer = ConversationSummarizer()
    old, recent = summarizer.split_for_summarization(messages, keep_recent=2)
    assert (len(old), len(recent)) == (2, 4)
    assert old + recent == messages
    assert summarizer.split_for_summarization(messages, keep_recent=3) == ([], messages)


def test_summary_prompt_and_message() -> None:
    summarizer = ConversationSummarizer()
    prompt = summarizer.format_summary_prompt(
        [{"role": "user", "content": "Stage?"}, {"content": "II"}]
    )
    assert "User: Stage?\nUnknown: II\n" in prompt
    message = summarizer.create_summary_message("Stage II")
    assert message == {"role": "system", "content": "[Prior context summary]\nStage II"}
    assert SummaryMessage(content="x").to_dict() == {"role": "system", "content": "x"}


def test_summary_prompt_omits_missing_content() -> None:
    prompt = ConversationSummarizer().format_summary_prompt(
        [{"role": "assistant", "content": None}]
    )
    assert "None" not in prompt


# ── User profile ─────────────────────────────────────────────────────────────


def user(*messages: str) -> list[dict[str, str]]:
    return [{"role": "user", "content": message} for message in messages]


def test_profile_learns_from_the_user_only_and_does_not_change_its_input() -> None:
    before = UserProfile(
        research_interests=["insulin"],
        interaction_preferences={"correction_count": 2},
        frequently_used={"datasets": ["SYNTH"]},
    )
    snapshot = json.dumps(before.to_dict())
    after = ProfileLearner().learn_from_conversation(
        before,
        [
            {"role": "assistant", "content": "Let us discuss asthma."},
            *user("Actually, I meant the melanoma tumor data source: SYNTH-2"),
        ],
    )
    assert after.research_interests == ["insulin", "tumor"]
    assert after.interaction_count == 1
    assert after.frequently_used == {"datasets": ["SYNTH", "SYNTH-2"]}
    assert after.interaction_preferences == {"correction_count": 3}
    assert json.dumps(before.to_dict()) == snapshot


def test_profile_does_not_repeat_what_it_already_knows() -> None:
    learner = ProfileLearner()
    messages = user('Use concept set: "Beta blockers" for hypertension')
    once = learner.learn_from_conversation(UserProfile(), messages)
    twice = learner.learn_from_conversation(once, messages)
    assert once.frequently_used == {"concept_sets": ["Beta blockers"]}
    assert twice.frequently_used == once.frequently_used
    assert twice.research_interests == once.research_interests == ["hypertension"]
    assert twice.interaction_count == 2


@pytest.mark.parametrize(
    ("messages", "expected"),
    [
        (["Just give me the code"], "terse"),
        (["Explain it step by step"], "verbose"),
        (["Short answer please", "Explain the staging"], None),
        (["Stage II"], None),
    ],
)
def test_verbosity_needs_a_clear_majority(
    messages: list[str], expected: str | None
) -> None:
    profile = ProfileLearner().learn_from_conversation(UserProfile(), user(*messages))
    assert profile.interaction_preferences.get("verbosity") == expected


def test_expertise_waits_for_enough_messages_then_moves_gradually() -> None:
    learner = ProfileLearner(min_interactions_for_calibration=2)
    first = learner.learn_from_conversation(UserProfile(), user("Map SNOMED to LOINC"))
    assert first.expertise_domains == {}
    second = learner.learn_from_conversation(first, user("Map SNOMED to LOINC"))
    assert second.expertise_domains == {"general": 0.65}  # 0.7 * 0.5 + 0.3 * 1
    third = learner.learn_from_conversation(second, user("I'm new to this"))
    assert third.expertise_domains == {"general": 0.455}  # 0.7 * 0.65 + 0.3 * 0
    fourth = learner.learn_from_conversation(third, user("Thanks"))
    assert fourth.expertise_domains == third.expertise_domains


def test_profile_summary_is_short_and_survives_serialization() -> None:
    profile = UserProfile(
        research_interests=list("abcdef"),
        expertise_domains={"w": 0.1, "x": 0.9, "y": 0.5, "z": 0.7},
        interaction_preferences={"verbosity": "terse"},
        interaction_count=4,
    )
    assert profile.get_context_string() == (
        "Research interests: a, b, c, d, e; Expertise: x(0.9), z(0.7), y(0.5); Prefers terse responses"
    )
    assert UserProfile.from_dict(json.loads(json.dumps(profile.to_dict()))) == profile
    assert UserProfile.from_dict({}).get_context_string() == ""


def test_correction_text_is_kept_only_on_request() -> None:
    messages = user("No, I meant the other synthetic case")
    default = ProfileLearner().learn_from_conversation(UserProfile(), messages)
    assert "synthetic case" not in json.dumps(default.to_dict())
    learner = ProfileLearner(keep_correction_text=True)
    kept = learner.learn_from_conversation(UserProfile(), messages)
    kept = learner.learn_from_conversation(kept, user("Actually, I meant this one"))
    assert kept.interaction_preferences == {
        "correction_count": 2,
        "corrections": [
            "No, I meant the other synthetic case",
            "Actually, I meant this one",
        ],
    }


@pytest.mark.parametrize(
    ("message", "interests"),
    [
        ("Open the imaging study", []),
        ("Review the staging", []),
        ("A covariant by coincidence", []),
        ("Hepatitis C genotype 1", []),
        ("Healthy aging", ["aging"]),
        ("Both lungs", ["lung"]),
        ("Two variants", ["variant"]),
        ("Lung adenocarcinoma", ["carcinoma", "lung"]),
        ("Old tumors", ["tumor"]),
        ("Type 2 disease", ["type 2"]),
    ],
)
def test_interests_ignore_unrelated_words(message: str, interests: list[str]) -> None:
    profile = ProfileLearner().learn_from_conversation(UserProfile(), user(message))
    assert profile.research_interests == interests


@pytest.mark.parametrize(
    ("messages", "expected"),
    [
        (
            ["Use cohort: Melanoma stage II with dataset: SYNTH"],
            {"concept_sets": ["Melanoma stage II"], "datasets": ["SYNTH"]},
        ),
        (
            ["cohort: Melanoma dataset: SYNTH"],
            {"concept_sets": ["Melanoma"], "datasets": ["SYNTH"]},
        ),
        (["cohort: Melanoma", "Jane has a rash"], {"concept_sets": ["Melanoma"]}),
        (
            ['cohort "Adults with asthma" please'],
            {"concept_sets": ["Adults with asthma"]},
        ),
        (["The cohort of patients like Jane Example"], {}),
        (["A database problem"], {}),
    ],
)
def test_only_explicitly_named_entities_are_remembered(
    messages: list[str], expected: dict[str, list[str]]
) -> None:
    profile = ProfileLearner().learn_from_conversation(UserProfile(), user(*messages))
    assert profile.frequently_used == expected


# ── Conversation store ───────────────────────────────────────────────────────


def conversation_database() -> Engine:
    """The columns Laravel's migration gives these tables."""
    engine = sqlite_engine("app")
    with engine.begin() as conn:
        for statement in (
            "CREATE TABLE app.abby_conversations (id INTEGER, user_id INTEGER)",
            "CREATE TABLE app.abby_messages (id INTEGER PRIMARY KEY, conversation_id INTEGER,"
            " role TEXT, content TEXT, metadata TEXT, created_at TEXT)",
            "INSERT INTO app.abby_conversations VALUES (10, 1), (11, 1), (20, 2)",
            "INSERT INTO app.abby_messages VALUES"
            " (1, 10, 'user', 'first', NULL, '2026-01-01'),"
            " (2, 11, 'user', 'second', NULL, '2026-01-02'),"
            " (3, 10, 'user', 'third', NULL, '2026-01-03'),"
            " (4, 20, 'user', 'someone else', NULL, '2026-01-04'),"
            " (5, 10, 'user', 'undated', NULL, NULL)",
        ):
            conn.execute(text(statement))
    return engine


class DirectionEmbedder:
    """Gives known texts known directions."""

    vectors = {"query": [2.0, 0.0], "first": [1.0, 0.0], "second": [1.0, 1.0]}

    def encode(self, values: list[str]) -> list[list[float]]:
        return [self.vectors.get(value, [0.0, 0.0]) for value in values]


def test_recent_messages_are_newest_first_and_only_the_users_own() -> None:
    store = ConversationStore(conversation_database(), FakeEmbedder())
    recent = store.get_recent(user_id=1)
    assert [m.content for m in recent] == ["third", "second", "first", "undated"]
    assert (recent[0].id, recent[0].conversation_id) == (3, 10)
    assert [m.content for m in store.get_recent(user_id=1, limit=1)] == ["third"]
    in_one = store.get_recent(user_id=1, conversation_id=10)
    assert [m.content for m in in_one] == ["third", "first", "undated"]
    assert store.get_recent(user_id=1, conversation_id=20) == []


def test_messages_are_stored_only_in_the_users_own_conversation() -> None:
    engine = conversation_database()
    store = ConversationStore(engine, FakeEmbedder())
    new_id = store.store_message(
        conversation_id=10, role="user", content="hello", user_id=1
    )
    newest = store.get_recent(user_id=1, limit=1)[0]
    assert (newest.id, newest.content, newest.role) == (new_id, "hello", "user")
    assert newest.created_at is not None
    with pytest.raises(LookupError, match="Conversation 20 not found"):
        store.store_message(conversation_id=20, role="user", content="x", user_id=1)
    assert [m.content for m in store.get_recent(user_id=2)] == ["someone else"]


def test_similar_messages_are_the_users_own_closest_first() -> None:
    store = ConversationStore(conversation_database(), DirectionEmbedder())
    found = store.search_similar(query="query", user_id=1)
    assert [(m.content, round(m.distance or 0.0, 3)) for m in found] == [
        ("first", 0.0),
        ("second", 0.293),
    ]
    assert found[1].conversation_id == 11
    assert len(store.search_similar(query="query", user_id=1, limit=1)) == 1
    near = store.search_similar(query="query", user_id=1, distance_threshold=0.2)
    assert [m.content for m in near] == ["first"]


def test_search_without_messages_does_not_load_the_model() -> None:
    store = ConversationStore(conversation_database(), BrokenEmbedder())
    assert store.search_similar(query="query", user_id=3) == []
    with pytest.raises(RuntimeError, match="model not loaded"):
        store.search_similar(query="query", user_id=1)


def test_store_failures_are_visible_without_the_message_text() -> None:
    # No tables: SQLAlchemy's own error would quote the parameters.
    store = ConversationStore(sqlite_engine("app"), FakeEmbedder())
    # Python 3.13 includes all source lines for the failing call in a traceback.
    marker = "unshared-message-content"
    with pytest.raises(StoreUnavailable) as failure:
        store.store_message(conversation_id=10, role="user", content=marker, user_id=1)
    shown = "".join(traceback.format_exception(failure.value))
    assert "Conversation store is unavailable (OperationalError)" in shown
    assert marker not in shown
    with pytest.raises(StoreUnavailable):
        store.get_recent(user_id=1)
    with pytest.raises(StoreUnavailable):
        store.search_similar(query="query", user_id=1)


# ── Concept graph ────────────────────────────────────────────────────────────

# 1 is the parent of 2, 3 and 4. 5 is a child of 2.
CONCEPTS = {
    1: "Neoplasm",
    2: "Melanoma",
    3: "Glioma",
    4: "Sarcoma",
    5: "Uveal melanoma",
}
ANCESTORS = [
    (1, 1, 0),
    (2, 2, 0),
    (1, 2, 1),
    (1, 3, 1),
    (1, 4, 1),
    (2, 5, 1),
    (1, 5, 2),
]


@pytest.fixture
def vocabulary() -> Engine:
    engine = sqlite_engine("vocab")
    with engine.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE vocab.concept (concept_id INTEGER, concept_name TEXT, domain_id TEXT,"
                " vocabulary_id TEXT, standard_concept TEXT)"
            )
        )
        conn.execute(
            text(
                "CREATE TABLE vocab.concept_ancestor (ancestor_concept_id INTEGER,"
                " descendant_concept_id INTEGER, min_levels_of_separation INTEGER)"
            )
        )
        conn.execute(
            text(
                "CREATE TABLE vocab.concept_relationship (concept_id_1 INTEGER, concept_id_2 INTEGER,"
                " relationship_id TEXT, invalid_reason TEXT)"
            )
        )
        for concept_id, name in CONCEPTS.items():
            conn.execute(
                text(
                    "INSERT INTO vocab.concept VALUES (:id, :name, 'Condition', 'SYNTH', 'S')"
                ),
                {"id": concept_id, "name": name},
            )
        for ancestor, descendant, levels in ANCESTORS:
            conn.execute(
                text("INSERT INTO vocab.concept_ancestor VALUES (:a, :d, :l)"),
                {"a": ancestor, "d": descendant, "l": levels},
            )
        conn.execute(
            text(
                "INSERT INTO vocab.concept_relationship VALUES"
                " (2, 3, 'Maps to', NULL), (2, 4, 'Is a', NULL), (2, 5, 'Maps to', 'D')"
            )
        )
    return engine


def graph(engine: Engine, redis: Any = None, **options: Any) -> KnowledgeGraphService:
    return KnowledgeGraphService(engine, redis or FakeRedis(), **options)


def ids(concepts: list[dict[str, Any]]) -> list[int]:
    return [c["concept_id"] for c in concepts]


def test_graph_walks_the_hierarchy_by_level(vocabulary: Engine) -> None:
    service = graph(vocabulary)
    assert service.get_concept(2) == {
        "concept_id": 2,
        "concept_name": "Melanoma",
        "domain_id": "Condition",
        "vocabulary_id": "SYNTH",
        "standard_concept": "S",
    }
    assert ids(service.get_ancestors(5)) == [2, 1]
    assert ids(service.get_ancestors(5, max_levels=1)) == [2]
    assert ids(service.get_descendants(1))[-1] == 5
    assert sorted(ids(service.get_descendants(1, max_levels=1))) == [2, 3, 4]
    assert service.get_descendants(1, max_levels=0) == []
    assert sorted(ids(service.get_siblings(2))) == [3, 4]
    assert service.get_siblings(1) == []


def test_descendants_are_limited_to_fifty(vocabulary: Engine) -> None:
    with vocabulary.begin() as conn:
        for concept_id in range(100, 160):
            conn.execute(
                text("INSERT INTO vocab.concept VALUES (:id, 'x', 'd', 'v', 'S')"),
                {"id": concept_id},
            )
            conn.execute(
                text("INSERT INTO vocab.concept_ancestor VALUES (3, :id, 1)"),
                {"id": concept_id},
            )
    assert len(graph(vocabulary).get_descendants(3)) == 50


def test_related_concepts_skip_invalid_links_and_filter_by_type(
    vocabulary: Engine,
) -> None:
    service = graph(vocabulary)
    assert sorted(ids(service.find_related(2))) == [3, 4]
    assert ids(service.find_related(2, ["Maps to"])) == [3]
    assert sorted(ids(service.find_related(2, ["Is a", "Maps to"]))) == [3, 4]
    assert service.find_related(2, ["x') OR 1=1 --"]) == []


def test_answers_are_cached_until_they_expire(vocabulary: Engine) -> None:
    redis = FakeRedis()
    service = graph(vocabulary, redis, cache_ttl=60, cache_prefix="t:")
    reads = [
        lambda: service.get_concept(2),
        lambda: service.get_concept(999),
        lambda: service.get_ancestors(5),
        lambda: service.get_descendants(1),
        lambda: service.get_siblings(2),
        lambda: service.find_related(2, ["Maps to"]),
    ]
    first = [read() for read in reads]
    assert first[1] is None
    assert all(key.startswith("t:") for key in redis.values)
    queries = count_queries(vocabulary)
    redis.now = 59
    assert [read() for read in reads] == first
    assert queries == []
    redis.now = 60
    assert [read() for read in reads] == first
    assert len(queries) >= len(reads) - 1


def test_a_broken_cache_does_not_stop_lookups(vocabulary: Engine) -> None:
    assert ids(graph(vocabulary, BrokenRedis()).get_ancestors(2)) == [1]


def test_database_failure_is_visible_and_not_cached() -> None:
    redis = FakeRedis()
    service = KnowledgeGraphService(DOWN, redis)
    lookups = [
        service.get_concept,
        service.get_ancestors,
        service.get_descendants,
        service.get_siblings,
        service.find_related,
    ]
    for lookup in lookups:
        with pytest.raises(StoreUnavailable, match="Vocabulary is unavailable"):
            lookup(2)
    assert redis.values == {}


def test_siblings_recover_after_a_database_failure(vocabulary: Engine) -> None:
    redis = FakeRedis()
    with pytest.raises(StoreUnavailable):
        KnowledgeGraphService(DOWN, redis).get_siblings(2)
    assert sorted(ids(graph(vocabulary, redis).get_siblings(2))) == [3, 4]


def test_graph_text_for_prompts() -> None:
    service = KnowledgeGraphService(RecordingEngine(), FakeRedis())
    concept = {
        "concept_id": 2,
        "concept_name": "Melanoma",
        "domain_id": "Condition",
        "relationship_id": "Is a",
    }
    assert service.format_hierarchy([concept, {}], "descendants") == (
        "Concept descendants:\n  1. Melanoma (ID: 2, Domain: Condition)\n  2. Unknown (ID: , Domain: )"
    )
    assert service.format_related([concept]) == (
        "Related concepts:\n  1. Melanoma (ID: 2, Relationship: Is a, Domain: Condition)"
    )
    assert service.format_hierarchy([]) == "No ancestors found."
    assert service.format_related([]) == "No related concepts found."


@pytest.mark.parametrize("service", [KnowledgeGraphService, DataProfileService])
def test_only_known_schemas_are_accepted(service: Any) -> None:
    with pytest.raises(ValueError, match="Invalid schema name"):
        service(RecordingEngine(), FakeRedis(), "vocab; DROP TABLE x")


# ── Data profile ─────────────────────────────────────────────────────────────


DOMAINS = [
    "conditions",
    "medications",
    "procedures",
    "measurements",
    "observations",
    "visits",
]


def profile_service(patients: int, conditions: int) -> DataProfileService:
    engine = sqlite_engine("clinical")
    with engine.begin() as conn:
        for table in ("patients", *DOMAINS):
            conn.execute(text(f"CREATE TABLE clinical.{table} (id INTEGER)"))
        conn.execute(text("ALTER TABLE clinical.conditions ADD COLUMN onset_date TEXT"))
        for i in range(patients):
            conn.execute(text("INSERT INTO clinical.patients VALUES (:i)"), {"i": i})
        for i in range(conditions):
            conn.execute(
                text("INSERT INTO clinical.conditions VALUES (:i, :day)"),
                {"i": i, "day": f"2026-01-{i + 1:02d}"},
            )
    return DataProfileService(engine, FakeRedis())


def test_profile_counts_every_domain() -> None:
    service = profile_service(patients=2, conditions=3)
    assert service.get_patient_count() == 2
    assert service.get_temporal_coverage() == {
        "min_date": "2026-01-01",
        "max_date": "2026-01-03",
    }
    density = service.get_domain_density()
    assert density[0] == {"domain": "conditions", "record_count": 3}
    assert sorted(d["domain"] for d in density) == sorted(DOMAINS)
    assert {d["record_count"] for d in density[1:]} == {0}


def test_profile_of_an_empty_database_has_one_critical_warning() -> None:
    summary = profile_service(patients=0, conditions=0).get_profile_summary()
    assert summary["patient_count"] == 0
    assert summary["temporal_coverage"] == {"min_date": None, "max_date": None}
    assert [(w["gap_type"], w["severity"]) for w in summary["warnings"]] == [
        ("empty_patients", "critical")
    ]
    assert summary["formatted_warnings"] == (
        "DATA QUALITY WARNINGS:\n"
        "  [CRITICAL] Domain: patients — Patients table is empty — no patients loaded"
    )


def test_gaps_are_reported_just_below_each_threshold() -> None:
    service = DataProfileService(RecordingEngine(), FakeRedis())
    density = [
        {"domain": "conditions", "record_count": 10},
        {"domain": "procedures", "record_count": 9},
    ]
    enough = {"min_date": date(2020, 1, 1), "max_date": date(2023, 1, 1)}  # 1096 days
    short = {"min_date": date(2020, 1, 1), "max_date": date(2022, 12, 30)}
    [sparse] = service.detect_data_gaps(10, density, enough)
    assert (sparse.gap_type, sparse.domain) == ("sparse_domain", "procedures")
    assert "(0.90 avg)" in sparse.message
    [temporal] = service.detect_data_gaps(10, density[:1], short)
    assert temporal.gap_type == "temporal_gap"
    assert service.detect_data_gaps(10, density[:1], {}) == []
    assert service.format_warnings([]) == "No data quality warnings detected."


def test_temporal_coverage_handles_no_rows() -> None:
    service = DataProfileService(RecordingEngine([]), FakeRedis())
    assert service.get_temporal_coverage() == {"min_date": None, "max_date": None}


def test_an_outage_is_not_reported_as_an_empty_database() -> None:
    broken = DataProfileService(DOWN, FakeRedis())
    for read in (
        broken.get_patient_count,
        broken.get_temporal_coverage,
        broken.get_domain_density,
        broken.get_profile_summary,
    ):
        with pytest.raises(StoreUnavailable, match="Clinical data is unavailable"):
            read()


# ── Institutional knowledge ──────────────────────────────────────────────────


def test_case_capture_builds_and_stores_an_artifact() -> None:
    engine, embedder = RecordingEngine([{"id": 5}]), FakeEmbedder()
    given = {"stage": "II"}
    artifact = KnowledgeCapture(engine, embedder).capture_case_creation(
        approved_for_sharing=True,
        user_id=7,
        case_name="Case A",
        disease_area="oncology",
        case_data=given,
        condition_codes=["C43"],
        case_summary="Synthetic",
        tags=["demo"],
        source_conversation_id=3,
    )
    assert (
        artifact.summary == "Clinical case definition for Case A in oncology. Synthetic"
    )
    assert embedder.seen == [f"Case A {artifact.summary}"]
    stored = dict(engine.params)
    assert json.loads(stored.pop("artifact_data")) == {
        "stage": "II",
        "condition_codes": ["C43"],
        "case_summary": "Synthetic",
    }
    assert stored == {
        "type": "case_pattern",
        "title": "Case A",
        "summary": artifact.summary,
        "tags": ["demo"],
        "disease_area": "oncology",
        "study_design": None,
        "created_by": 7,
        "source_conversation_id": 3,
        "embedding": "[0.5,-1.0]",
    }
    assert given == {"stage": "II"}
    assert engine.commits == 1


@pytest.mark.parametrize("embedder", [None, BrokenEmbedder()])
def test_capture_still_stores_without_an_embedding(embedder: Any) -> None:
    engine = RecordingEngine([{"id": 5}])
    KnowledgeCapture(engine, embedder).capture_case_creation(
        approved_for_sharing=True, user_id=7, case_name="Case A"
    )
    assert engine.params["embedding"] is None
    assert engine.params["disease_area"] is None
    assert engine.params["artifact_data"] == "{}"


def test_analysis_capture_records_its_design() -> None:
    engine = RecordingEngine([{"id": 5}])
    artifact = KnowledgeCapture(engine).capture_analysis_completion(
        approved_for_sharing=True,
        user_id=7,
        analysis_name="Survival",
        study_design="cohort",
        disease_area="oncology",
        analysis_data={"years": 5},
    )
    assert artifact.summary == "cohort analysis configuration for Survival in oncology"
    assert (engine.params["type"], engine.params["study_design"]) == (
        "analysis_config",
        "cohort",
    )


def test_corrections_and_findings_return_their_ids() -> None:
    engine = RecordingEngine([{"id": 8}], [{"id": 9}], [{"id": 10}])
    capture = KnowledgeCapture(engine)
    assert (
        capture.capture_correction(
            approved_for_sharing=True,
            user_id=7,
            original_response="a",
            correction="b",
            context={"turn": 1},
        )
        == 8
    )
    assert engine.params["context"] == '{"turn": 1}'
    assert engine.params["applied_globally"] is False
    assert (
        capture.capture_correction(
            approved_for_sharing=True, user_id=7, original_response="a", correction="b"
        )
        == 9
    )
    assert engine.params["context"] is None
    finding = capture.capture_data_finding(
        approved_for_sharing=True,
        discovered_by=7,
        affected_domain="conditions",
        affected_tables=["clinical.conditions"],
        finding_summary="gap",
    )
    assert finding == 10
    assert (engine.params["severity"], engine.params["verified"]) == ("info", False)
    capture.increment_usage(5)
    assert engine.params == {"artifact_id": 5}
    assert engine.commits == 4


def test_nothing_is_shared_without_approval() -> None:
    engine, embedder = RecordingEngine([{"count": 9}], []), FakeEmbedder()
    capture = KnowledgeCapture(engine, embedder)
    attempts: list[Callable[[], object]] = [
        lambda: capture.capture_case_creation(user_id=7, case_name="Case A"),
        lambda: capture.capture_analysis_completion(
            user_id=7,
            analysis_name="Survival",
            study_design="cohort",
            disease_area="oncology",
            analysis_data={},
        ),
        lambda: capture.capture_correction(
            user_id=7, original_response="a", correction="b"
        ),
        lambda: capture.capture_data_finding(
            discovered_by=7,
            affected_domain="conditions",
            affected_tables=[],
            finding_summary="gap",
        ),
        lambda: FAQPromoter(engine, threshold=1).check_and_promote("Staging?", "AJCC"),
    ]
    for attempt in attempts:
        with pytest.raises(SharingNotApproved, match="must approve it"):
            attempt()
    assert engine.calls == []
    assert embedder.seen == []


def test_knowledge_base_failures_are_visible() -> None:
    capture, faq = (
        KnowledgeCapture(DOWN, FakeEmbedder()),
        FAQPromoter(DOWN, threshold=1),
    )
    attempts: list[Callable[[], object]] = [
        lambda: capture.capture_case_creation(
            user_id=7, case_name="Case A", approved_for_sharing=True
        ),
        lambda: capture.capture_correction(
            user_id=7, original_response="a", correction="b", approved_for_sharing=True
        ),
        lambda: capture.increment_usage(5),
        lambda: capture.search_similar("melanoma"),
        lambda: KnowledgeSurfacer(capture).suggest("melanoma"),
        lambda: faq.get_faqs(),
        lambda: faq.check_and_promote("Staging?", "AJCC", approved_for_sharing=True),
    ]
    for attempt in attempts:
        with pytest.raises(StoreUnavailable, match="Knowledge base is unavailable"):
            attempt()


def test_artifact_search_filters_by_type_and_status() -> None:
    engine = RecordingEngine([{"id": 1, "title": "Case A"}], [])
    capture = KnowledgeCapture(engine, FakeEmbedder())
    assert capture.search_similar("melanoma", limit=2, artifact_type="faq") == [
        {"id": 1, "title": "Case A"}
    ]
    assert engine.params == {
        "embedding": "[0.5,-1.0]",
        "limit": 2,
        "artifact_type": "faq",
    }
    assert "embedding IS NOT NULL AND type = :artifact_type" in engine.sql
    assert capture.search_similar("melanoma") == []
    assert "artifact_type" not in engine.sql


def test_artifact_search_needs_a_working_embedder() -> None:
    engine = RecordingEngine()
    assert KnowledgeCapture(engine).search_similar("melanoma") == []
    assert KnowledgeCapture(engine)._embed("melanoma") is None
    with pytest.raises(StoreUnavailable, match="embedding failed"):
        KnowledgeCapture(engine, BrokenEmbedder()).search_similar("melanoma")
    assert engine.calls == []


def test_knowledge_capture_binds_every_parameter() -> None:
    engine = RecordingEngine([{"id": 1}], [{"id": 2}], [])
    capture = KnowledgeCapture(engine, FakeEmbedder())
    capture.capture_case_creation(
        approved_for_sharing=True, user_id=7, case_name="Case A"
    )
    capture.capture_correction(
        approved_for_sharing=True,
        user_id=7,
        original_response="a",
        correction="b",
        context={"turn": 1},
    )
    capture.search_similar("melanoma")
    assert len(engine.calls) == 3 and engine.unbound() == set()


class StubSearch:
    def __init__(self, results: list[dict[str, Any]]) -> None:
        self.results = results
        self.limit: int | None = None

    def search_similar(self, query: str, limit: int) -> list[dict[str, Any]]:
        self.limit = limit
        return self.results


def test_surfacing_drops_distant_artifacts() -> None:
    search = StubSearch(
        [
            {"id": 1, "distance": 0.1},
            {"id": 2, "distance": 0.3},
            {"id": 3, "distance": 0.31},
        ]
    )
    found = KnowledgeSurfacer(search).suggest(
        "melanoma", max_results=4, max_distance=0.3
    )
    assert [f["id"] for f in found] == [1, 2]
    assert search.limit == 4


def test_surfaced_artifacts_become_prompt_text() -> None:
    surfacer = KnowledgeSurfacer(StubSearch([]))
    assert surfacer.format_for_prompt([]) == ""
    assert surfacer.format_for_prompt(
        [
            {
                "type": "faq",
                "title": "Staging",
                "summary": "Use AJCC",
                "usage_count": 3,
            },
            {},
        ]
    ) == (
        "INSTITUTIONAL KNOWLEDGE (from other clinicians):\n"
        "  [faq] Staging — Use AJCC (used 3x)\n"
        "  [unknown] Untitled —  (used 0x)"
    )


def test_artifact_search_returns_the_distance_that_surfacing_filters_on() -> None:
    engine = RecordingEngine([])
    KnowledgeSurfacer(KnowledgeCapture(engine, FakeEmbedder())).suggest("melanoma")
    assert "AS distance" in engine.sql and "WHERE status = 'active'" in engine.sql


def test_faq_is_promoted_only_at_the_threshold() -> None:
    below = RecordingEngine([{"count": 2}])
    assert (
        FAQPromoter(below, threshold=3).check_and_promote(
            "How is it staged?", "AJCC", approved_for_sharing=True
        )
        is False
    )
    assert len(below.calls) == 1
    assert below.params == {"pattern": "%How is it staged?%"}

    reached = RecordingEngine([{"count": 3}], [])
    assert (
        FAQPromoter(reached, threshold=3).check_and_promote(
            "q" * 300, "a" * 1100, approved_for_sharing=True
        )
        is True
    )
    assert reached.calls[0][1] == {"pattern": "%" + "q" * 100 + "%"}
    assert reached.params == {"title": "q" * 255, "summary": "a" * 1000}
    assert reached.commits == 1


def test_faq_threshold_defaults_to_the_setting(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "institutional_faq_threshold", 2)
    assert (
        FAQPromoter(RecordingEngine([{"count": 2}], [])).check_and_promote(
            "Staging?", "AJCC", approved_for_sharing=True
        )
        is True
    )
    assert (
        FAQPromoter(RecordingEngine([])).check_and_promote(
            "Staging?", "AJCC", approved_for_sharing=True
        )
        is False
    )


def test_faq_list() -> None:
    engine = RecordingEngine([{"id": 1, "title": "Staging?"}])
    assert FAQPromoter(engine).get_faqs(limit=5) == [{"id": 1, "title": "Staging?"}]
    assert engine.params == {"limit": 5}


def test_a_blank_question_is_never_promoted() -> None:
    assert (
        FAQPromoter(RecordingEngine([{"count": 9}], []), threshold=3).check_and_promote(
            "", "AJCC", approved_for_sharing=True
        )
        is False
    )


def test_faq_pattern_matches_the_question_literally() -> None:
    engine = RecordingEngine([{"count": 0}])
    FAQPromoter(engine, threshold=3).check_and_promote(
        " 100% of T_1\\? ", "AJCC", approved_for_sharing=True
    )
    assert engine.params == {"pattern": "%100\\% of T\\_1\\\\?%"}
