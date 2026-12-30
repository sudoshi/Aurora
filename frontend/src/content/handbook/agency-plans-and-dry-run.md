---
id: agency-plans-and-dry-run
title: Agency plans and dry run
section: Assistance
order: 730
status: disconnected
summary: Defines Abby's internal Plan-Confirm-Execute orchestration engine, DAG wave executor, risk-tagged tool registry, and side-effect-free dry-run simulator.
---

## Purpose

Agency plans and dry run implement a safety-gated orchestration architecture inside `ai/app/agency/` for multi-step assistant actions: validating tool calls against strict JSON schemas, previewing side effects in dry-run mode, requiring explicit user confirmation within a 30-minute window, and executing approved steps only after writing an action-log entry.

These modules are `disconnected` from the live web application: no FastAPI router in `ai/app/main.py` or Laravel endpoint currently mounts `PlanEngine`, `DAGExecutor`, or `DryRunSimulator`.

## Data

### Tool registry (`ai/app/agency/tool_registry.py`)

Eleven tools are registered in `ToolRegistry::default()` across three risk tiers (`low`, `medium`, `high`). Five are explicitly marked unavailable (`unavailable_reason`) and rejected during plan creation:

| Tool name | Risk level | Confirmation | Status in `ToolRegistry::default()` |
|---|---|---|---|
| `case_lookup` | `low` | No | Available (`GET /cases/{case_id}`) |
| `patient_search` | `low` | No | Available (`GET /patients/search`) |
| `compare_cases` | `low` | No | Available (query tool) |
| `export_results` | `low` | No | Available (`entity_type = cases`, `format = json`) |
| `session_create` | `medium` | Yes | Available (`POST /sessions`) |
| `team_add_member` | `medium` | Yes | Available (`POST /cases/{case_id}/team`) |
| `decision_propose` | `medium` | Yes | Disabled (`"AI proposals must go through the reviewed decision draft"`) |
| `note_create` | `medium` | Yes | Disabled (`"Aurora has no endpoint for it"`) |
| `run_patient_analysis` | `medium` | Yes | Disabled (`"Aurora has no endpoint for it"`) |
| `run_risk_assessment` | `medium` | Yes | Disabled (`"Aurora has no endpoint for it"`) |
| `execute_sql` | `high` | Yes | Disabled (`"Aurora has no endpoint for it"`) |

## Method

### Plan-Confirm-Execute lifecycle (`ai/app/agency/plan_engine.py`)

1. **`create_plan`:** validates every step against `ToolRegistry::validate_call` (rejecting unknown tools, unavailable tools, missing required parameters, extra parameters, wrong types, or timezone-less ISO-8601 dates), checks unique `step_id` and backward-only `depends_on` references, and stores an in-memory `ActionPlan` in `pending` status with a 30-minute expiration (`_PLAN_TTL_MINUTES = 30`).
2. **`approve_plan`:** requires `status = pending` and not expired, deep-copies `approved_steps`, and transitions to `approved`.
3. **`execute_plan`:**
   - Refuses with `PlanStateError` unless `status = approved`, current `calls()` still equal `approved_steps` (tamper check), and both `action_logger` and `api_client` are configured.
   - Fails expired plans without running steps.
   - Runs steps sequentially: before each step, writes an `"attempt"` entry to `action_logger` (if logging fails, the step does not run and remaining steps are skipped). After execution, writes an `"execute"` log entry; any step returning `success != True` or failing to log stops subsequent steps (`skipped`) and marks the plan `failed`.

### DAG wave execution (`ai/app/agency/dag_executor.py`) and dry run (`dry_run.py`)

- `DAGPlan::get_execution_waves` applies Kahn's topological sort, rejecting duplicate IDs, unknown dependencies, or cycles. `DAGExecutor::execute` runs each wave concurrently via `asyncio.gather` and skips any downstream step whose dependency failed or was skipped.
- `DryRunSimulator::simulate` / `simulate_plan` invokes `TOOL_DESCRIPTIONS` lambdas without calling Aurora APIs or mutating state, always returning `{"simulated": True, ...}`.

## Interpretation

Because `PlanEngine` requires a configured `ActionLogger` and fails closed when an attempt cannot be logged, no agency write can run silently without an audit record. Because five tools carry `unavailable_reason`, even if an HTTP surface mounts `PlanEngine` in the future, `decision_propose` and `execute_sql` cannot be placed in a plan.

## Limits

- **Not mounted in HTTP API or browser UI.** `ai/app/main.py` registers no agency router, and `PlanEngine._plans` is an in-memory Python dictionary that does not persist across worker restarts.
- `PlanEngine::execute_plan` runs steps sequentially rather than delegating to `DAGExecutor`; `DAGExecutor` does not itself verify plan approval (approval is enforced only by `PlanEngine`).
- Five of eleven registered tools (`decision_propose`, `note_create`, `run_patient_analysis`, `run_risk_assessment`, `execute_sql`) are disabled via `unavailable_reason`.

## Access and audit

When invoked programmatically, `PlanEngine` forwards the requesting user's Sanctum bearer token (`auth_token`, excluded from `to_dict()` and `repr`) to Aurora's authenticated API endpoints (inheriting Laravel policies and `LogPhiAccess`) and logs `"attempt"` and `"execute"` records fail-closed through `ActionLogger`.

Related capabilities: [Abby assistant](/handbook/abby-assistant), [Decision drafting](/handbook/decision-drafting), [Audit log](/handbook/audit-log).

## Implementation sources

- `ai/app/agency/plan_engine.py` (`PlanStatus`, `PlanStep`, `ActionPlan`, `PlanEngine`, `_PLAN_TTL_MINUTES`)
- `ai/app/agency/tool_registry.py` (`RiskLevel`, `ToolDefinition`, `ToolRegistry`, `validate_call`)
- `ai/app/agency/dag_executor.py` (`DAGStep`, `DAGPlan`, `DAGExecutor`)
- `ai/app/agency/dry_run.py` (`TOOL_DESCRIPTIONS`, `DryRunSimulator`)
- `ai/app/main.py` (mounted FastAPI routers)
