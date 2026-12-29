# Laravel to FastAPI service access

Laravel authenticates the user, checks case access and applies API limits before sending a request. FastAPI separately requires an application bearer token. It accepts an unauthenticated liveness probe at `/api/ai/health`. The private `/internal/metrics` endpoint uses a different credential. The service rejects application requests when its identity is absent or shorter than 32 characters.

- On a fresh isolated beta, `scripts/beta.sh init` creates `BETA_AI_TOKEN`. Compose supplies it to Laravel and FastAPI as `AI_SERVICE_TOKEN`. It never becomes a Vite build variable.
- For a connected environment, provision a distinct random value per site through the approved secret store. Set the same `AI_SERVICE_TOKEN` on the calling Laravel processes and their local AI service only. Use separate credentials for metrics, model providers and the relay. A legacy site without the new value must complete this step before enabling AI calls.
- Keep FastAPI on a private network. Use an authenticated encrypted transport across hosts. Laravel's AI client suppresses redirects and uses its own authorization header for service calls. Relay and browser credentials are not forwarded as the application identity.
- Use `scripts/beta.sh contracts` and the local Copilot and Abby tests to verify the application path. A healthy liveness endpoint alone does not verify the credential. An unavailable model is expected in the disconnected profile.

`python3 federation/integration/smoke_ai.py` creates independent synthetic services with temporary per-site identities. It checks that credentials remain local, aggregate exchanges contain no patient rows and local search remains available when a relay fails. It cannot establish that a real network, remote peer or model is approved.
