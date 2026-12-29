"""Plan Engine — Plan-Confirm-Execute orchestration for Abby agency actions.

The engine manages the lifecycle of an :class:`ActionPlan`:

1. ``create_plan()`` — validates tool names and builds a PENDING plan.
2. ``approve_plan()`` — user confirmation transitions to APPROVED.
3. ``execute_plan()`` — runs an approved plan once, step by step. Each step is
   logged before it runs and again with its result. Without a log entry,
   nothing runs.

A plan expires after a configurable TTL (default 30 minutes) to prevent
stale approvals.
"""

from __future__ import annotations

import asyncio
import copy
import logging
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from enum import Enum
from typing import Any, Optional

logger = logging.getLogger(__name__)

_PLAN_TTL_MINUTES = 30


class PlanStateError(ValueError):
    """The plan's state, or a missing dependency, does not allow this."""


# ---------------------------------------------------------------------------
# Enumerations
# ---------------------------------------------------------------------------


class PlanStatus(str, Enum):
    """Lifecycle states of an :class:`ActionPlan`."""

    PENDING = "pending"
    APPROVED = "approved"
    EXECUTING = "executing"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


# ---------------------------------------------------------------------------
# Data classes
# ---------------------------------------------------------------------------


@dataclass
class PlanStep:
    """A single tool invocation within an :class:`ActionPlan`.

    Parameters
    ----------
    tool_name:
        Registered tool name (validated against :class:`~.ToolRegistry`).
    parameters:
        Keyword arguments forwarded to the tool executor.
    status:
        Execution state — ``"pending"``, ``"success"``, ``"failed"``, or
        ``"skipped"``.
    result:
        Raw return value from the tool executor (set after execution).
    error:
        Error message if execution failed.
    """

    tool_name: str
    parameters: dict[str, Any]
    status: str = "pending"
    result: Optional[dict[str, Any]] = None
    error: Optional[str] = None

    def to_dict(self) -> dict[str, Any]:
        """Serialise the step to a plain dict."""
        return {
            "tool_name": self.tool_name,
            "parameters": self.parameters,
            "status": self.status,
            "result": self.result,
            "error": self.error,
        }


@dataclass
class ActionPlan:
    """A multi-step plan awaiting user confirmation before execution.

    Parameters
    ----------
    plan_id:
        UUID string uniquely identifying this plan.
    user_id:
        ID of the user who requested the plan.
    description:
        Natural-language summary of what the plan will accomplish.
    steps:
        Ordered list of :class:`PlanStep` objects.
    status:
        Current lifecycle state (see :class:`PlanStatus`).
    created_at:
        UTC timestamp when the plan was created.
    expires_at:
        UTC timestamp after which the plan must not be executed.
    auth_token:
        Sanctum Bearer token used when making API calls on behalf of the user.
    approved_steps:
        Copy of the calls the user approved. A plan that no longer matches it
        does not run.
    """

    plan_id: str
    user_id: int
    description: str
    steps: list[PlanStep]
    status: PlanStatus
    created_at: datetime
    expires_at: datetime
    auth_token: str = field(repr=False)
    approved_steps: Optional[list[tuple[str, dict[str, Any]]]] = field(
        default=None, repr=False
    )

    # ------------------------------------------------------------------
    # Properties
    # ------------------------------------------------------------------

    def calls(self) -> list[tuple[str, dict[str, Any]]]:
        """Return a copy of each step's tool name and parameters."""
        return [(s.tool_name, copy.deepcopy(s.parameters)) for s in self.steps]

    @property
    def is_expired(self) -> bool:
        """Return ``True`` if the plan has passed its expiry time."""
        return datetime.now(tz=timezone.utc) > self.expires_at

    # ------------------------------------------------------------------
    # Serialisation
    # ------------------------------------------------------------------

    def to_dict(self) -> dict[str, Any]:
        """Serialise the plan to a plain dict (auth_token excluded)."""
        return {
            "plan_id": self.plan_id,
            "user_id": self.user_id,
            "description": self.description,
            "steps": [s.to_dict() for s in self.steps],
            "status": self.status.value,
            "created_at": self.created_at.isoformat(),
            "expires_at": self.expires_at.isoformat(),
        }


# ---------------------------------------------------------------------------
# Engine
# ---------------------------------------------------------------------------


class PlanEngine:
    """Orchestrates the Plan-Confirm-Execute loop for agency actions.

    Parameters
    ----------
    tool_registry:
        Registry of available tools.  Defaults to
        :meth:`~.ToolRegistry.default` when ``None``.
    action_logger:
        :class:`~.ActionLogger` instance for persisting execution records.
        Plans do not run without one.
    api_client:
        :class:`~.AgencyApiClient` instance for Aurora API calls.
        Plans do not run without one.
    db_engine:
        SQLAlchemy engine used by action_logger.  May be ``None``.
    """

    def __init__(
        self,
        tool_registry: Any = None,
        action_logger: Any = None,
        api_client: Any = None,
        db_engine: Any = None,
    ) -> None:
        if tool_registry is None:
            from app.agency.tool_registry import ToolRegistry

            tool_registry = ToolRegistry.default()

        self._registry = tool_registry
        self._logger = action_logger
        self._api_client = api_client
        self._db_engine = db_engine

        # In-memory plan store (keyed by plan_id)
        self._plans: dict[str, ActionPlan] = {}

    # ------------------------------------------------------------------
    # Plan lifecycle
    # ------------------------------------------------------------------

    def create_plan(
        self,
        user_id: int,
        description: str,
        steps: list[dict[str, Any]],
        auth_token: str,
        ttl_minutes: int = _PLAN_TTL_MINUTES,
    ) -> ActionPlan:
        """Validate and create a new PENDING :class:`ActionPlan`.

        Parameters
        ----------
        user_id:
            ID of the requesting user.
        description:
            Natural-language description of the plan's intent.
        steps:
            List of dicts with ``tool_name`` and ``parameters`` keys.
        auth_token:
            Sanctum Bearer token for API calls.
        ttl_minutes:
            How many minutes before the plan expires (default 30).

        Returns
        -------
        ActionPlan
            The newly created plan in PENDING status.

        Raises
        ------
        ValueError
            If a step uses an unknown or unavailable tool, has missing or
            invalid parameters, repeats a ``step_id``, or depends on a step
            that does not come before it.
        """
        # Validate all tool names before creating anything
        earlier: set[Optional[str]] = set()
        for step_dict in steps:
            self._registry.validate_call(
                step_dict.get("tool_name", ""), step_dict.get("parameters", {})
            )
            step_id = step_dict.get("step_id")
            if step_id is not None and step_id in earlier:
                raise ValueError(f"Step id '{step_id}' is used twice")
            for dependency in step_dict.get("depends_on", []):
                if dependency not in earlier:
                    raise ValueError(
                        f"Step '{step_id}' depends on '{dependency}', "
                        "which does not come before it"
                    )
            earlier.add(step_id)

        now = datetime.now(tz=timezone.utc)
        plan_steps = [
            PlanStep(
                tool_name=s["tool_name"],
                parameters=copy.deepcopy(s.get("parameters", {})),
            )
            for s in steps
        ]
        plan = ActionPlan(
            plan_id=str(uuid.uuid4()),
            user_id=user_id,
            description=description,
            steps=plan_steps,
            status=PlanStatus.PENDING,
            created_at=now,
            expires_at=now + timedelta(minutes=ttl_minutes),
            auth_token=auth_token,
        )
        self._plans[plan.plan_id] = plan
        logger.info(
            "Created plan %s for user %d (%d steps)",
            plan.plan_id,
            user_id,
            len(plan_steps),
        )
        return plan

    def approve_plan(self, plan: ActionPlan) -> None:
        """Transition *plan* from PENDING to APPROVED.

        Raises
        ------
        PlanStateError
            If the plan is not pending or has expired.
        """
        self._require_state(plan, PlanStatus.PENDING)
        if plan.is_expired:
            raise PlanStateError("This plan has expired")
        plan.approved_steps = plan.calls()
        plan.status = PlanStatus.APPROVED
        logger.info("Plan %s approved by user %d", plan.plan_id, plan.user_id)

    def cancel_plan(self, plan: ActionPlan) -> None:
        """Transition a plan that has not started to CANCELLED (terminal state)."""
        self._require_state(plan, PlanStatus.PENDING, PlanStatus.APPROVED)
        plan.status = PlanStatus.CANCELLED
        logger.info("Plan %s cancelled", plan.plan_id)

    @staticmethod
    def _require_state(plan: ActionPlan, *allowed: PlanStatus) -> None:
        if plan.status not in allowed:
            raise PlanStateError(f"This plan is {plan.status.value}")

    def get_plan(self, plan_id: str) -> Optional[ActionPlan]:
        """Return the :class:`ActionPlan` for *plan_id*, or ``None``."""
        return self._plans.get(plan_id)

    # ------------------------------------------------------------------
    # Execution
    # ------------------------------------------------------------------

    async def execute_plan(self, plan: ActionPlan) -> ActionPlan:
        """Execute an APPROVED plan once, step by step.

        Steps are executed in order.  If any step fails, remaining steps are
        marked as ``"skipped"`` and the plan status is set to FAILED.

        Parameters
        ----------
        plan:
            An APPROVED :class:`ActionPlan`.

        Returns
        -------
        ActionPlan
            The same plan object with updated step statuses.

        Raises
        ------
        PlanStateError
            If the plan is not approved, was changed after approval, or the
            action log or API client is missing. Nothing has run.
        """
        self._require_state(plan, PlanStatus.APPROVED)
        if plan.calls() != plan.approved_steps:
            raise PlanStateError("This plan was changed after it was approved")
        if self._logger is None or self._api_client is None:
            raise PlanStateError("The action log or API client is not configured")

        if plan.is_expired:
            plan.status = PlanStatus.FAILED
            logger.warning("Plan %s expired before execution", plan.plan_id)
            return plan

        plan.status = PlanStatus.EXECUTING
        failed = False

        for step in plan.steps:
            if failed:
                step.status = "skipped"
                continue

            if not self._log_action(step, plan, "attempt"):
                step.status = "failed"
                step.error = "Not run: the action log is unavailable"
                failed = True
                continue

            try:
                result = await self._execute_step(step, plan)
            except asyncio.CancelledError:
                step.status = "failed"
                step.error = "Interrupted: the outcome is unknown"
                for later in plan.steps:
                    if later.status == "pending":
                        later.status = "skipped"
                plan.status = PlanStatus.FAILED
                raise
            except Exception as exc:
                logger.exception("Step %s failed with exception", step.tool_name)
                result = {"success": False, "error": str(exc) or type(exc).__name__}

            step.result = result
            if result.get("success") is True:
                step.status = "success"
            else:
                step.status = "failed"
                step.error = result.get("error", "Unknown error")
                failed = True

            if not self._log_action(step, plan, "execute", result):
                # The step has run, so its status stands, but nothing more may run.
                step.error = step.error or "Done, but the result could not be logged"
                failed = True

        plan.status = PlanStatus.FAILED if failed else PlanStatus.COMPLETED
        return plan

    async def _execute_step(self, step: PlanStep, plan: ActionPlan) -> dict[str, Any]:
        """Route a single step to the appropriate tool executor.

        Tool executors are imported lazily to avoid circular imports.
        """
        from app.agency.tools.query_tools import (
            execute_compare_cases,
            execute_export_results,
        )

        tool_map: dict[str, Callable[..., Awaitable[Any]]] = {
            # Read-only tools
            "case_lookup": self._execute_api_tool,
            "patient_search": self._execute_api_tool,
            "compare_cases": execute_compare_cases,
            "export_results": execute_export_results,
            # Write tools
            "session_create": self._execute_api_tool,
            "team_add_member": self._execute_api_tool,
        }

        executor = tool_map.get(step.tool_name)
        if executor is None:
            return {
                "success": False,
                "error": f"No executor for tool '{step.tool_name}'",
            }

        # For generic API tools, pass the tool_name as context
        if executor == self._execute_api_tool:
            return await self._execute_api_tool(
                api_client=self._api_client,
                params=step.parameters,
                auth_token=plan.auth_token,
                tool_name=step.tool_name,
            )

        return await executor(
            api_client=self._api_client,
            params=step.parameters,
            auth_token=plan.auth_token,
        )

    async def _execute_api_tool(
        self,
        api_client: Any,
        params: dict[str, Any],
        auth_token: str,
        tool_name: str = "",
    ) -> dict[str, Any]:
        """Generic executor for tools that map directly to Aurora API endpoints."""
        if tool_name == "case_lookup":
            return await api_client.call(
                "GET", f"/cases/{params['case_id']}", auth_token
            )
        if tool_name == "patient_search":
            query = {"q": params["query"]}
            if "limit" in params:
                query["limit"] = params["limit"]
            return await api_client.call(
                "GET", "/patients/search", auth_token, params=query
            )
        if tool_name == "session_create":
            return await api_client.call("POST", "/sessions", auth_token, data=params)
        if tool_name == "team_add_member":
            member = {k: v for k, v in params.items() if k != "case_id"}
            return await api_client.call(
                "POST", f"/cases/{params['case_id']}/team", auth_token, data=member
            )
        return {"success": False, "error": f"No API mapping for tool '{tool_name}'"}

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _log_action(
        self,
        step: PlanStep,
        plan: ActionPlan,
        action_type: str,
        result: Optional[dict[str, Any]] = None,
    ) -> bool:
        """Persist an action log entry and return whether that worked."""
        try:
            tool_def = self._registry.get(step.tool_name)
            self._logger.log_action(
                user_id=plan.user_id,
                action_type=action_type,
                tool_name=step.tool_name,
                risk_level=tool_def.risk_level.value if tool_def else "unknown",
                parameters=step.parameters,
                result=result,
                plan=plan.to_dict(),
            )
        except Exception:
            logger.exception("Failed to log %s of %s", action_type, step.tool_name)
            return False
        return True
