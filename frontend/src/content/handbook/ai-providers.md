---
id: ai-providers
title: AI providers
section: Administration and security
order: 1030
route: /admin/ai-providers
status: limited
summary: Shows which language model Abby uses and its daily use. Super-admins of connected sites can change providers and test connections.
---

## Purpose

Aurora's assistant and copilot workflows support a local Ollama model server as well as configured external large language model (LLM) providers. The `AI providers` screen lets a `super-admin` inspect configured providers, select an active provider, edit models and credentials, and run live connectivity checks. In the synthetic beta deployment (`beta.synthetic = true`), provider configuration is read-only (`RequireConnectedMode:read-only`). A synthetic beta can use Google Gemini instead, with a key set by the operator in the private server settings.

## Using it

1. Open `Administration` from the left sidebar and open `AI providers` (requires `super-admin`).
2. Review configured providers, their enabled toggle, hosting region, configured `Model`, and which provider carries the `Active` badge (in synthetic beta, all settings and actions are read-only).
3. In a connected deployment, expand a provider to edit `Model` and either `Server address` (for Ollama) or `API key` (for cloud providers), then click `Save settings`.
4. Click `Test connection` to verify reachability and credential validity before activating a provider.
5. Enable the provider and click `Make active` so it becomes the sole active provider row in `ai_provider_settings`.

## Data

- **`ai_provider_settings` (`AiProviderSetting`):** `provider_type`, `display_name`, `is_enabled` (boolean), `is_active` (boolean), `model` (up to 200 characters), `settings` (cast with Laravel's `encrypted:array`, encrypted at rest using `APP_KEY`), and `updated_by`.
- **Supported provider types in `AiProviderController::test`:**

| Provider type | Test endpoint called | Timeout |
|---|---|---|
| `ollama` | `{base_url}/api/tags` (default `http://localhost:11434`) | 5 s |
| `anthropic` | `POST https://api.anthropic.com/v1/messages` (`claude-haiku-4-5-20251001`, `max_tokens: 1`) | 10 s |
| `openai` | `GET https://api.openai.com/v1/models` | 10 s |
| `gemini` | `GET https://generativelanguage.googleapis.com/v1/models` | 10 s |
| `deepseek` | `GET https://api.deepseek.com/models` | 10 s |
| `qwen` | `GET https://dashscope.aliyuncs.com/compatible-mode/v1/models` | 10 s |
| `moonshot` | `GET https://api.moonshot.cn/v1/models` | 10 s |
| `mistral` | `GET https://api.mistral.ai/v1/models` | 10 s |

- **`app.ai_usage` (`2026_12_29_233000_create_ai_usage.php`):** stores counts and timings only (`user_id`, `feature`, `provider`, `model`, `status`, `tokens_in`, `tokens_out`, `latency_ms`, `created_at`) for Gemini usage accounting; prompts and answers are never written to this table.

## Method

### The Gemini connection in the synthetic beta

The operator sets `BETA_GEMINI_API_KEY` in the private `runtime.env` and rebuilds. The AI service refuses to start with a key unless `SYNTHETIC_DATA_ONLY=true` (`ai/app/config.py::Settings::validate_model_config`). With no key, every model feature stays off.

`Connected model` on `AI providers` shows the active model and today's requests and tokens against the daily limits (`GET /api/ai/usage`, computed since midnight UTC by `gemini.py::usage_today`). Each call adds a row to `app.ai_usage` (counting thinking tokens in `tokens_out`). If the usage table cannot be read, `_check_limit` fails closed and makes no call. An answer that Google cuts short (`finishReason != "STOP"`) is reported as unavailable and never shown as complete.

### Provider configuration (`AiProviderController`)

- **Updating settings (`PUT /api/admin/ai-providers/{type}`):** filters out any key sent back as `__stored__` so masked secrets are preserved, merges incoming `settings` keys onto the existing stored `settings` array, and saves the result through the `encrypted:array` Eloquent cast.
- **Secret masking (`present`):** every API response (`index`, `show`, `update`, `activate`, `enable`, `disable`) replaces any non-empty `settings` key matching `/(key|secret|token|password)/i` with the sentinel `__stored__` so decrypted credentials never reach the browser.
- **Single-active invariant (`POST /api/admin/ai-providers/{type}/activate`):** runs inside a database transaction that sets `is_active = false` on all rows in `ai_provider_settings` and then sets `is_active = true` on the selected `provider_type`.
- **Enable and disable:** toggles `is_enabled` independently of `is_active`.
- **Testing (`POST /api/admin/ai-providers/{type}/test`):** probes the upstream API directly from the Laravel backend; for Ollama, it returns the list of installed model names from `/api/tags`. For Anthropic, both HTTP 200 and HTTP 400 (valid key, minimal prompt) count as a valid key while HTTP 401 reports an invalid key.

## Interpretation

Activating a provider marks it in `ai_provider_settings`, while runtime AI services in `ai/` also enforce separate environment settings and cloud safety gates (see [Abby assistant](/handbook/abby-assistant), [Decision drafting](/handbook/decision-drafting), and [Data handling and threat model](/handbook/data-handling-and-threat-model)). A green test result confirms network reachability and API key validity from the Laravel container; it does not approve sending protected health information (PHI) to a cloud provider.

## Limits

- **Read-only in synthetic beta:** `/api/admin/ai-providers/*` is guarded by `RequireConnectedMode:read-only`, so `GET` requests succeed while `PUT` and `POST` (`update`, `enable`, `disable`, `activate`, `test`) are rejected whenever `beta.synthetic = true`.
- **Anthropic key test sends a live completion request:** `testAnthropic` sends a 1-token message (`"Hi"`) to `claude-haiku-4-5-20251001` rather than a read-only models list, incurring a minimal API call on each test.
- **Gemini test passes key in URL query string:** `testGemini` passes `?key={apiKey}` in the request URL; ensure outbound proxy logs do not retain query strings.

## Access and audit

All endpoints under `/api/admin/ai-providers/*` require Sanctum authentication, `RequireAssignedAccount`, `role:super-admin`, and `RequireConnectedMode:read-only`. Every update, enable, disable, and activation records `updated_by = auth()->id()` on the `ai_provider_settings` row.

Related pages: [Abby assistant](/handbook/abby-assistant), [Decision drafting](/handbook/decision-drafting), [Data handling and threat model](/handbook/data-handling-and-threat-model), [System health and metrics](/handbook/system-health-and-metrics).

## Implementation sources

- `ai/app/services/gemini.py` (`generate`, `stream`, `usage_today`, `_record`, `_check_limit`)
- `ai/app/config.py` (`Settings`, `active_model`)
- `ai/app/routers/health.py` (`usage`)
- `backend/database/migrations/2026_12_29_233000_create_ai_usage.php` (`app.ai_usage`)
- `backend/app/Http/Controllers/Admin/AiProviderController.php` (`AiProviderController`)
- `backend/app/Models/AiProviderSetting.php` (`AiProviderSetting`)
- `backend/app/Http/Middleware/RequireConnectedMode.php` (`RequireConnectedMode`)
- `backend/routes/api.php` (admin AI provider routes)
- `frontend/src/features/administration/pages/AiProvidersPage.tsx` (`AiProvidersPage`)
- `frontend/src/features/administration/pages/AdminDashboardPage.tsx`
- `frontend/src/features/administration/components/ProviderCard.tsx`
- `frontend/src/features/administration/components/SecretField.tsx`
