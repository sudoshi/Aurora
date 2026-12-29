"""Agency plans, dependency graphs, tool registry and workflow templates.

The real plan engine, tool executors and API client run here. Only the HTTP
transport and the action log are fakes, and all data is synthetic.
"""

import asyncio
import json
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy.dialects import postgresql

from app.agency.action_logger import ActionLogger
from app.agency.api_client import AgencyApiClient
from app.agency.dag_executor import DAGExecutor, DAGPlan, DAGStep
from app.agency.dry_run import DryRunSimulator
from app.agency.plan_engine import PlanEngine, PlanStateError, PlanStatus
from app.agency.tool_registry import RiskLevel, ToolDefinition, ToolRegistry
from app.agency.workflow_templates import WorkflowTemplates

TOKEN = "synthetic-token"
LOOKUP = {"tool_name": "case_lookup", "parameters": {"case_id": 7}}
MEMBER = {
    "tool_name": "team_add_member",
    "parameters": {"case_id": 7, "user_id": 9, "role": "observer"},
}
SESSION = {
    "title": "Synthetic",
    "scheduled_at": "2030-01-01T09:00:00+00:00",
    "session_type": "ad_hoc",
}


class FakeLog:
    """Stands in for the database-backed action log."""

    def __init__(self, works_for=1000):
        self.entries = []
        self.works_for = works_for

    def log_action(self, **entry):
        if len(self.entries) >= self.works_for:
            raise RuntimeError("log offline")
        self.entries.append(entry)
        return len(self.entries)


class FakeAurora:
    """Answers the real API client's requests without a network."""

    def __init__(self):
        self.requests = []
        self.failures = {}

    def __call__(self, request):
        route = f"{request.method} {request.url.path}"
        self.requests.append(request)
        failure = self.failures.get(route)
        if isinstance(failure, Exception):
            raise failure
        if failure is not None:
            return failure
        return httpx.Response(
            200, json={"success": True, "message": "OK", "data": {"route": route}}
        )

    @property
    def routes(self):
        return [f"{r.method} {r.url.path}" for r in self.requests]


@pytest.fixture
def aurora(monkeypatch):
    fake = FakeAurora()
    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        "app.agency.api_client.httpx.AsyncClient",
        lambda **kw: real_client(transport=httpx.MockTransport(fake), **kw),
    )
    return fake


@pytest.fixture
def log():
    return FakeLog()


@pytest.fixture
def engine(aurora, log):
    return PlanEngine(
        action_logger=log, api_client=AgencyApiClient("https://aurora.invalid/")
    )


def approved(engine, *steps, **kwargs):
    plan = engine.create_plan(3, "Synthetic plan", list(steps), TOKEN, **kwargs)
    engine.approve_plan(plan)
    return plan


def statuses(plan):
    return [step.status for step in plan.steps]


# --- Plan lifecycle ---------------------------------------------------------


def test_a_new_plan_waits_for_approval_and_can_be_found(engine, aurora):
    plan = engine.create_plan(3, "Synthetic plan", [LOOKUP], TOKEN)

    assert plan.status is PlanStatus.PENDING
    assert plan.expires_at - plan.created_at == timedelta(minutes=30)
    assert engine.get_plan(plan.plan_id) is plan
    assert engine.get_plan("missing") is None
    assert aurora.requests == []


def test_a_plan_with_any_unknown_tool_is_not_created(engine):
    with pytest.raises(ValueError, match="Unknown tool 'erase_everything'"):
        engine.create_plan(3, "Bad", [LOOKUP, {"tool_name": "erase_everything"}], TOKEN)
    with pytest.raises(ValueError, match="Unknown tool ''"):
        engine.create_plan(3, "Bad", [{"parameters": {}}], TOKEN)
    assert engine._plans == {}


def test_a_serialised_plan_leaves_out_the_token(engine):
    plan = engine.create_plan(3, "Synthetic plan", [LOOKUP], TOKEN)
    data = json.loads(json.dumps(plan.to_dict()))

    assert TOKEN not in json.dumps(data)
    assert data["status"] == "pending"
    assert data["steps"] == [
        {**LOOKUP, "status": "pending", "result": None, "error": None}
    ]


async def test_an_expired_plan_does_nothing(engine, aurora, log):
    plan = approved(engine, LOOKUP)
    plan.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    await engine.execute_plan(plan)

    assert plan.status is PlanStatus.FAILED
    assert statuses(plan) == ["pending"]
    assert aurora.requests == [] and log.entries == []


@pytest.mark.parametrize("state", ["pending", "cancelled", "completed", "failed"])
async def test_only_an_approved_plan_runs(engine, aurora, log, state):
    plan = engine.create_plan(3, "Synthetic plan", [MEMBER], TOKEN)
    plan.status = PlanStatus(state)
    with pytest.raises(PlanStateError, match=f"This plan is {state}"):
        await engine.execute_plan(plan)
    assert aurora.requests == [] and log.entries == []


async def test_a_plan_runs_once_even_if_started_twice_together(engine, aurora):
    plan = approved(engine, MEMBER)
    results = await asyncio.gather(
        engine.execute_plan(plan), engine.execute_plan(plan), return_exceptions=True
    )
    assert results[0] is plan and isinstance(results[1], PlanStateError)
    assert len(aurora.requests) == 1


def test_only_a_pending_plan_can_be_approved(engine):
    cancelled = engine.create_plan(3, "Synthetic plan", [LOOKUP], TOKEN)
    engine.cancel_plan(cancelled)
    expired = engine.create_plan(3, "Synthetic plan", [LOOKUP], TOKEN, ttl_minutes=-1)
    for plan, message in ((cancelled, "is cancelled"), (expired, "has expired")):
        before = plan.status
        with pytest.raises(PlanStateError, match=message):
            engine.approve_plan(plan)
        assert plan.status is before


async def test_a_plan_can_be_cancelled_until_it_starts(engine):
    engine.cancel_plan(approved(engine, LOOKUP))
    finished = await engine.execute_plan(approved(engine, LOOKUP))
    with pytest.raises(PlanStateError, match="is completed"):
        engine.cancel_plan(finished)


async def test_only_the_calls_that_were_approved_can_run(engine, aurora):
    source = {"tool_name": "case_lookup", "parameters": {"case_id": 7}}
    plan = approved(engine, source)
    source["parameters"]["case_id"] = 8  # the caller's copy: no effect
    assert plan.steps[0].parameters == {"case_id": 7}

    plan.steps[0].parameters["case_id"] = 8
    with pytest.raises(PlanStateError, match="changed after it was approved"):
        await engine.execute_plan(plan)
    assert aurora.requests == []


@pytest.mark.parametrize(
    ("steps", "message"),
    [
        ([("a", ["ghost"])], "'a' depends on 'ghost'"),
        ([("a", ["b"]), ("b", [])], "'a' depends on 'b'"),
        ([("a", ["a"])], "'a' depends on 'a'"),
        ([("a", []), ("a", [])], "'a' is used twice"),
    ],
)
def test_a_plan_with_unresolved_dependencies_is_not_created(engine, steps, message):
    steps = [{**LOOKUP, "step_id": i, "depends_on": d} for i, d in steps]
    with pytest.raises(ValueError, match=message):
        engine.create_plan(3, "Bad", steps, TOKEN)


# --- Tool parameters --------------------------------------------------------


@pytest.mark.parametrize(
    "case_id", [None, "7", "../patients", 0, -1, True, 7.0, [7], "None"]
)
def test_an_identifier_must_be_a_positive_integer(engine, case_id):
    with pytest.raises(ValueError, match="'case_id'"):
        approved(
            engine, {"tool_name": "case_lookup", "parameters": {"case_id": case_id}}
        )


@pytest.mark.parametrize(
    ("tool", "params", "message"),
    [
        ("case_lookup", {}, "needs a value for 'case_id'"),
        ("case_lookup", [7], "parameters as an object"),
        ("case_lookup", {"case_id": 7, "extra": 1}, "does not accept 'extra'"),
        ("patient_search", {"query": "  "}, "must not be blank"),
        ("patient_search", {"query": "x", "limit": 101}, "must be at most 100"),
        ("team_add_member", {**MEMBER["parameters"], "role": "owner"}, "one of"),
        ("session_create", {**SESSION, "case_id": 7}, "does not accept 'case_id'"),
        ("session_create", {**SESSION, "scheduled_at": "soon"}, "ISO 8601"),
        ("session_create", {**SESSION, "scheduled_at": "2030-01-01"}, "time zone"),
        ("export_results", {"entity_type": "analyses", "entity_id": 1}, "one of"),
        (
            "export_results",
            {"entity_type": "cases", "entity_id": 1, "format": "csv"},
            "one of",
        ),
    ],
)
def test_invalid_parameters_are_refused(engine, tool, params, message):
    with pytest.raises(ValueError, match=message):
        engine.create_plan(3, "Bad", [{"tool_name": tool, "parameters": params}], TOKEN)


# --- Plan execution ---------------------------------------------------------


async def test_steps_run_in_order_as_the_user_and_are_logged(engine, aurora, log):
    plan = approved(engine, LOOKUP, MEMBER)
    await engine.execute_plan(plan)

    assert plan.status is PlanStatus.COMPLETED
    assert aurora.routes == ["GET /api/cases/7", "POST /api/cases/7/team"]
    assert {r.headers["Authorization"] for r in aurora.requests} == {f"Bearer {TOKEN}"}
    assert aurora.requests[0].content == b""
    assert plan.steps[0].result["data"] == {"route": "GET /api/cases/7"}
    assert [
        (e["action_type"], e["tool_name"], e["risk_level"], e["user_id"])
        for e in log.entries
    ] == [
        ("attempt", "case_lookup", "low", 3),
        ("execute", "case_lookup", "low", 3),
        ("attempt", "team_add_member", "medium", 3),
        ("execute", "team_add_member", "medium", 3),
    ]
    assert TOKEN not in json.dumps(log.entries) and TOKEN not in repr(plan)


async def test_each_step_is_logged_before_its_request(engine, aurora, log):
    seen = []
    log.log_action = lambda **e: seen.append((e["action_type"], len(aurora.requests)))
    await engine.execute_plan(approved(engine, MEMBER))
    assert seen == [("attempt", 0), ("execute", 1)]


@pytest.mark.parametrize(
    ("tool", "params", "route", "body"),
    [
        ("session_create", SESSION, "POST /api/sessions", SESSION),
        (
            "team_add_member",
            MEMBER["parameters"],
            "POST /api/cases/7/team",
            {"user_id": 9, "role": "observer"},
        ),
    ],
)
async def test_each_write_tool_sends_its_request(
    engine, aurora, tool, params, route, body
):
    plan = approved(engine, {"tool_name": tool, "parameters": params})
    await engine.execute_plan(plan)

    assert statuses(plan) == ["success"]
    assert aurora.routes == [route]
    assert json.loads(aurora.requests[0].content) == body


async def test_search_comparison_and_export_only_read(engine, aurora):
    plan = approved(
        engine,
        {"tool_name": "patient_search", "parameters": {"query": "a&b", "limit": 5}},
        {"tool_name": "patient_search", "parameters": {"query": "c"}},
        {"tool_name": "compare_cases", "parameters": {"case_a_id": 1, "case_b_id": 2}},
        {
            "tool_name": "export_results",
            "parameters": {"entity_type": "cases", "entity_id": 3},
        },
    )
    await engine.execute_plan(plan)

    assert aurora.routes == [
        "GET /api/patients/search",
        "GET /api/patients/search",
        "GET /api/cases/1",
        "GET /api/cases/2",
        "GET /api/cases/3",
    ]
    assert dict(aurora.requests[0].url.params) == {"q": "a&b", "limit": "5"}
    assert dict(aurora.requests[1].url.params) == {"q": "c"}
    assert plan.steps[2].result["case_b"] == {"route": "GET /api/cases/2"}
    assert plan.steps[3].result["entity"] == {"route": "GET /api/cases/3"}


@pytest.mark.parametrize(
    ("failure", "error"),
    [
        (httpx.Response(403, json={"message": "Not on this case"}), "Not on this case"),
        (httpx.Response(502, text=""), "HTTP 502"),
        (httpx.Response(302, headers={"Location": "https://x.invalid"}), "HTTP 302"),
        (httpx.Response(200, text="<html>login</html>"), "Aurora did not return JSON"),
        (httpx.Response(200, json={"success": False, "message": "No"}), "No"),
        (httpx.ReadTimeout("slow"), "Request timed out after 30.0s"),
        (httpx.ConnectError("no route"), "no route"),
    ],
)
async def test_a_failed_step_stops_the_plan(engine, aurora, log, failure, error):
    aurora.failures["POST /api/cases/7/team"] = failure
    plan = approved(engine, LOOKUP, MEMBER, LOOKUP)
    await engine.execute_plan(plan)

    assert plan.status is PlanStatus.FAILED
    assert statuses(plan) == ["success", "failed", "skipped"]
    assert plan.steps[1].error == error
    assert len(aurora.requests) == 2
    assert [e["result"]["success"] for e in log.entries if e["result"]] == [True, False]


@pytest.mark.parametrize("failing", ["GET /api/cases/1", "GET /api/cases/2"])
async def test_a_comparison_fails_if_either_case_is_unavailable(
    engine, aurora, failing
):
    aurora.failures[failing] = httpx.Response(404, json={"message": "Case not found"})
    plan = approved(
        engine,
        {"tool_name": "compare_cases", "parameters": {"case_a_id": 1, "case_b_id": 2}},
    )
    await engine.execute_plan(plan)
    assert plan.steps[0].error == "Case not found"


async def test_a_step_that_raises_is_logged_and_stops_the_plan(
    engine, log, monkeypatch
):
    async def broken(*args, **kwargs):
        raise RuntimeError("synthetic failure")

    monkeypatch.setattr(engine._api_client, "call", broken)
    plan = await engine.execute_plan(approved(engine, LOOKUP, MEMBER))
    assert statuses(plan) == ["failed", "skipped"]
    assert log.entries[-1]["result"] == {"success": False, "error": "synthetic failure"}


async def test_an_interrupted_step_does_not_look_finished(engine, monkeypatch):
    started = asyncio.Event()

    async def hang(*args, **kwargs):
        started.set()
        await asyncio.Event().wait()

    monkeypatch.setattr(engine._api_client, "call", hang)
    plan = approved(engine, MEMBER, LOOKUP)
    task = asyncio.create_task(engine.execute_plan(plan))
    await started.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert plan.status is PlanStatus.FAILED
    assert statuses(plan) == ["failed", "skipped"]
    assert "outcome is unknown" in plan.steps[0].error


async def test_nothing_is_sent_if_the_log_is_down(engine, aurora, log):
    log.works_for = 0
    plan = await engine.execute_plan(approved(engine, MEMBER, LOOKUP))
    assert plan.status is PlanStatus.FAILED
    assert statuses(plan) == ["failed", "skipped"]
    assert "Not run" in plan.steps[0].error
    assert aurora.requests == []


async def test_the_plan_stops_if_a_result_cannot_be_logged(engine, aurora, log):
    log.works_for = 1
    plan = await engine.execute_plan(approved(engine, MEMBER, LOOKUP))
    assert plan.status is PlanStatus.FAILED
    assert statuses(plan) == ["success", "skipped"]  # the request did go through
    assert "could not be logged" in plan.steps[0].error
    assert len(aurora.requests) == 1


@pytest.mark.parametrize("missing", ["action_logger", "api_client"])
async def test_a_plan_needs_a_log_and_an_api_client(aurora, missing):
    parts = {
        "action_logger": FakeLog(),
        "api_client": AgencyApiClient("https://aurora.invalid"),
    }
    engine = PlanEngine(**{**parts, missing: None})
    with pytest.raises(PlanStateError, match="not configured"):
        await engine.execute_plan(approved(engine, LOOKUP))
    assert aurora.requests == []


async def test_a_registered_tool_without_an_executor_fails(aurora, log):
    registry = ToolRegistry()
    registry.register(ToolDefinition("inert", "Does nothing", RiskLevel.LOW))
    engine = PlanEngine(registry, log, AgencyApiClient("https://aurora.invalid"))
    plan = await engine.execute_plan(approved(engine, {"tool_name": "inert"}))
    assert plan.steps[0].error == "No executor for tool 'inert'"


async def test_an_empty_plan_completes(engine):
    plan = await engine.execute_plan(approved(engine))
    assert plan.status is PlanStatus.COMPLETED


# --- API client and action log ----------------------------------------------


@pytest.mark.parametrize("explicit", [True, False])
async def test_a_blank_address_sends_nothing(aurora, monkeypatch, explicit):
    monkeypatch.setattr(
        "app.agency.api_client.settings.agency_api_base_url",
        "https://live.invalid" if explicit else "",
    )
    client = AgencyApiClient("") if explicit else AgencyApiClient()
    result = await client.call("GET", "/cases/7", TOKEN)
    assert result["error"] == "Agency API address is not configured"
    assert aurora.requests == []


@pytest.mark.parametrize(
    "path", ["/cases/../patients", "/cases/7?x=1", "/cases/%2e%2e", "//x.invalid", ""]
)
async def test_an_unsafe_path_sends_nothing(aurora, path):
    result = await AgencyApiClient("https://aurora.invalid").call("GET", path, TOKEN)
    assert result["error"] == "Unsafe API path refused"
    assert aurora.requests == []


async def test_an_empty_success_has_no_data(aurora):
    aurora.failures["GET /api/cases/7"] = httpx.Response(204)
    client = AgencyApiClient("https://aurora.invalid")
    assert await client.call("GET", "/cases/7", TOKEN) == {
        "success": True,
        "status": 204,
        "data": None,
    }


def test_the_log_statement_binds_every_value():
    sent = []

    class Connection:
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            pass

        def execute(self, statement, params):
            compiled = statement.compile(dialect=postgresql.dialect())
            sent.append((set(compiled.params), params))
            return self

        def fetchone(self):
            return [41]

        def commit(self):
            sent.append("commit")

    class Engine:
        connect = Connection

    row_id = ActionLogger(Engine()).log_action(
        user_id=3,
        action_type="attempt",
        tool_name="inert",
        risk_level="low",
        parameters={"case_id": 7},
    )
    (bound, params), commit = sent
    assert row_id == 41 and commit == "commit"
    assert bound == set(params)
    assert params["parameters"] == '{"case_id": 7}' and params["result"] is None


# --- Dependency graphs ------------------------------------------------------


def graph(**dependencies):
    """graph(b="a") is step b depending on step a; list each step once."""
    return DAGPlan(
        [
            DAGStep(id=k, tool_name="inert", parameters={}, depends_on=v.split())
            for k, v in dependencies.items()
        ]
    )


def waves(plan):
    return [[step.id for step in wave] for wave in plan.get_execution_waves()]


def test_steps_are_grouped_by_dependency_whatever_their_order():
    assert waves(graph(d="b c", b="a", c="a", a="", solo="")) == [
        ["a", "solo"],
        ["b", "c"],
        ["d"],
    ]
    assert waves(graph()) == []


@pytest.mark.parametrize(
    ("plan", "message"),
    [
        (graph(a="b", b="a"), "cycle"),
        (graph(a="a"), "cycle"),
        (graph(ok="", a="b", b="a"), "cycle"),
        (graph(a="ghost"), "unknown dependency 'ghost'"),
    ],
)
async def test_an_invalid_graph_runs_nothing(plan, message):
    ran = []

    async def run(step):
        ran.append(step.id)

    with pytest.raises(ValueError, match=message):
        await DAGExecutor().execute(plan, run)
    assert ran == []


def test_repeated_step_ids_are_rejected():
    step = DAGStep(id="a", tool_name="inert", parameters={})
    with pytest.raises(ValueError, match="unique"):
        DAGPlan(
            [step, DAGStep(id="a", tool_name="other", parameters={})]
        ).get_execution_waves()


async def test_a_wave_runs_together_and_finishes_before_the_next():
    together = asyncio.Barrier(2)
    finished = []

    async def run(step):
        if step.id in ("b", "c"):
            await together.wait()  # only passes if both are running at once
        if step.id == "d":
            assert sorted(finished) == ["a", "b", "c"]
        finished.append(step.id)
        return {"success": True, "from": step.id}

    plan = graph(a="", b="a", c="a", d="b c")
    async with asyncio.timeout(5):
        assert await DAGExecutor().execute(plan, run) is plan

    assert {s.status for s in plan.steps} == {"success"}
    assert plan.to_dict()["steps"][3] == {
        "id": "d",
        "tool_name": "inert",
        "parameters": {},
        "depends_on": ["b", "c"],
        "status": "success",
        "result": {"success": True, "from": "d"},
    }


async def run_with_failure(plan):
    async def run(step):
        if step.id == "bad":
            raise RuntimeError("synthetic failure")
        return {"success": True}

    await DAGExecutor().execute(plan, run)
    return {s.id: s.status for s in plan.steps}


async def test_a_failure_skips_its_dependents_but_not_other_branches():
    plan = graph(bad="", good="", after_bad="bad good", after_good="good")
    assert await run_with_failure(plan) == {
        "bad": "failed",
        "good": "success",
        "after_bad": "skipped",
        "after_good": "success",
    }
    assert plan.steps[0].result == {"error": "synthetic failure"}


async def test_a_failure_skips_indirect_dependents():
    result = await run_with_failure(graph(bad="", child="bad", grandchild="child"))
    assert result == {"bad": "failed", "child": "skipped", "grandchild": "skipped"}


@pytest.mark.parametrize("result", [{"success": False}, {"success": 1}, {}, None])
async def test_a_step_must_report_success(result):
    async def run(step):
        return result

    plan = await DAGExecutor().execute(graph(a="", b="a"), run)
    assert [s.status for s in plan.steps] == ["failed", "skipped"]


async def test_a_graph_runs_once():
    plan = graph(good="")
    await run_with_failure(plan)
    with pytest.raises(ValueError, match="already run"):
        await run_with_failure(plan)


# --- Tool registry ----------------------------------------------------------


def test_registry_lookup_order_and_replacement():
    registry = ToolRegistry()
    registry.register(ToolDefinition("one", "First", RiskLevel.LOW))
    registry.register(ToolDefinition("two", "Second", RiskLevel.HIGH))
    registry.register(ToolDefinition("one", "Replaced", RiskLevel.MEDIUM))

    assert registry.get("missing") is None
    assert [t.description for t in registry.list_tools()] == ["Replaced", "Second"]
    assert registry.list_by_risk(RiskLevel.LOW) == []
    assert registry.format_for_prompt() == (
        "Available agency tools:\n  - one [medium]: Replaced\n  - two [high]: Second"
    )


def test_new_tools_need_confirmation_and_do_not_share_schemas():
    one = ToolDefinition("one", "First", RiskLevel.LOW)
    two = ToolDefinition("two", "Second", RiskLevel.LOW)
    one.parameters_schema["type"] = "object"
    assert one.requires_confirmation and two.parameters_schema == {}


def test_every_default_tool_that_is_not_read_only_needs_confirmation():
    registry = ToolRegistry.default()
    assert {t.name for t in registry.list_tools() if not t.requires_confirmation} == {
        "case_lookup",
        "patient_search",
        "compare_cases",
        "export_results",
    }
    assert {t.name for t in registry.list_by_risk(RiskLevel.HIGH)} == {"execute_sql"}
    for tool in registry.list_tools():
        schema = tool.parameters_schema
        assert set(schema["required"]) <= set(schema["properties"]), tool.name


def test_tools_without_a_safe_endpoint_are_refused_and_not_offered(engine):
    registry = ToolRegistry.default()
    unavailable = {t.name for t in registry.list_tools() if t.unavailable_reason}
    assert unavailable == {
        "decision_propose",
        "note_create",
        "run_patient_analysis",
        "run_risk_assessment",
        "execute_sql",
    }
    for name in unavailable:
        assert f"- {name} " not in registry.format_for_prompt()
        with pytest.raises(ValueError, match=f"'{name}' is not available"):
            engine.create_plan(3, "Bad", [{"tool_name": name}], TOKEN)


def test_a_dry_run_describes_every_tool():
    steps = [
        DAGStep(id=t.name, tool_name=t.name, parameters={"case_id": 7})
        for t in ToolRegistry.default().list_tools()
    ]
    results = dict(
        zip([s.id for s in steps], DryRunSimulator().simulate_plan(steps), strict=True)
    )
    assert all(r["simulated"] and "note" not in r for r in results.values())
    assert results["team_add_member"]["case_id"] == 7


def test_default_registries_are_independent():
    ToolRegistry.default().register(ToolDefinition("extra", "Extra", RiskLevel.LOW))
    assert ToolRegistry.default().get("extra") is None


# --- Workflow templates -----------------------------------------------------

TEMPLATES = {
    "case_review": lambda: WorkflowTemplates.case_review(7, "Review", [21, 22]),
    "patient_risk_assessment": lambda: WorkflowTemplates.patient_risk_assessment(11),
    "case_comparison": lambda: WorkflowTemplates.case_comparison(7, 8),
}


def as_graph(steps):
    return DAGPlan(
        [
            DAGStep(s["step_id"], s["tool_name"], s["parameters"], s["depends_on"])
            for s in steps
        ]
    )


def test_only_templates_that_can_run_are_offered(engine):
    offered = {t["name"] for t in WorkflowTemplates.list_templates()}
    assert offered == {"case_comparison"}
    prompt = WorkflowTemplates.format_for_prompt()
    for name, build in TEMPLATES.items():
        assert (name in prompt) == (name in offered)
        if name in offered:
            engine.create_plan(3, name, build(), TOKEN)
        else:
            with pytest.raises(ValueError, match="not available|needs a value"):
                engine.create_plan(3, name, build(), TOKEN)


@pytest.mark.parametrize("name", TEMPLATES)
def test_templates_use_registered_tools_and_known_parameters(name):
    seen = set()
    for step in TEMPLATES[name]():
        assert set(step["depends_on"]) <= seen, step["step_id"]
        seen.add(step["step_id"])
        schema = ToolRegistry.default().get(step["tool_name"]).parameters_schema
        assert set(schema["required"]) <= set(step["parameters"]), step["step_id"]
        assert set(step["parameters"]) <= set(schema["properties"]), step["step_id"]


def test_case_review_steps():
    steps = TEMPLATES["case_review"]()
    assert waves(as_graph(steps)) == [
        ["case_lookup"],
        ["session_create", "run_patient_analysis"],
        ["team_add_member_0", "team_add_member_1", "decision_propose"],
    ]
    assert steps[2]["parameters"] == {"case_id": 7, "user_id": 21, "role": "observer"}
    steps = WorkflowTemplates.case_review(7, "Review", decision_type="synthetic")
    assert [s["step_id"] for s in steps] == [
        "case_lookup",
        "session_create",
        "run_patient_analysis",
        "decision_propose",
    ]
    assert steps[-1]["parameters"]["decision_type"] == "synthetic"


def test_risk_assessment_steps():
    with_note = WorkflowTemplates.patient_risk_assessment(11, "model-x")
    without = WorkflowTemplates.patient_risk_assessment(11, include_case_notes=False)
    assert waves(as_graph(with_note)) == [
        ["patient_search"],
        ["run_patient_analysis"],
        ["run_risk_assessment"],
        ["export_results", "note_create"],
    ]
    assert with_note[2]["parameters"]["risk_model"] == "model-x"
    assert "note_create" not in [s["step_id"] for s in without]


async def test_case_comparison_runs_from_start_to_finish(engine, aurora):
    steps = TEMPLATES["case_comparison"]()
    assert waves(as_graph(steps)) == [
        ["case_lookup_a", "case_lookup_b"],
        ["compare_cases"],
    ]
    plan = await engine.execute_plan(approved(engine, *steps))
    assert plan.status is PlanStatus.COMPLETED
    assert set(aurora.routes) == {"GET /api/cases/7", "GET /api/cases/8"}
