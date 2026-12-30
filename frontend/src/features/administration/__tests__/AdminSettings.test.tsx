import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { PermissionMatrix } from "../components/PermissionMatrix";
import AiProvidersPage from "../pages/AiProvidersPage";
import AuthProvidersPage from "../pages/AuthProvidersPage";

const stamps = { created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };

describe("Administration settings", () => {
  beforeEach(() => vi.stubEnv("VITE_SYNTHETIC_BETA", ""));
  afterEach(() => {
    vi.unstubAllEnvs();
    resetStores();
    server.resetHandlers();
  });

  it("never shows the stored key marker, and sends a key only when one is typed", async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    server.use(
      http.get("/api/admin/ai-providers", () => HttpResponse.json([{ provider_type: "openai", display_name: "OpenAI", model: "model-a", is_enabled: true, is_active: true, settings: { api_key: "__stored__" }, ...stamps }])),
      http.put("/api/admin/ai-providers/openai", async ({ request }) => { sent.push(await request.json()); return HttpResponse.json({}); }),
    );
    renderWithProviders(<AiProvidersPage />);

    const key = await screen.findByLabelText("OpenAI API key");
    expect(key).toHaveValue("");
    expect(screen.getByText("A key is stored. Enter a new one to replace it.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    await user.type(key, "new-value");
    await user.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(sent).toHaveLength(2));

    expect(sent).toEqual([{ model: "model-a", settings: {} }, { model: "model-a", settings: { api_key: "new-value" } }]);
  });

  it("keeps the type of each sign-in setting and sends only what changed", async () => {
    const user = userEvent.setup();
    let sent: unknown;
    server.use(
      http.get("/api/admin/auth-providers", () => HttpResponse.json([{ provider_type: "oidc", display_name: "OpenID Connect", is_enabled: false, priority: 1, settings: { client_secret: "__stored__", scopes: ["openid"], pkce_enabled: true, client_id: "aurora" }, ...stamps }])),
      http.put("/api/admin/auth-providers/oidc", async ({ request }) => { sent = await request.json(); return HttpResponse.json({}); }),
    );
    renderWithProviders(<AuthProvidersPage />);

    await user.click(await screen.findByRole("button", { name: /configure/i }));
    expect(screen.getByLabelText("Client secret")).toHaveValue("");
    await user.type(screen.getByLabelText("Scopes"), ", email");
    await user.click(screen.getByLabelText("PKCE enabled"));
    await user.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => expect(sent).toEqual({ settings: { scopes: ["openid", "email"], pkce_enabled: false } }));
  });

  it("saves only the roles whose permissions changed", async () => {
    const user = userEvent.setup();
    const saved: Record<string, unknown> = {};
    server.use(http.put("/api/admin/roles/:id", async ({ params, request }) => { saved[String(params.id)] = await request.json(); return HttpResponse.json({}); }));
    const view = { id: 1, name: "fingerprint.view", guard_name: "sanctum" };
    renderWithProviders(
      <PermissionMatrix
        permissionsByDomain={{ fingerprint: [view] }}
        roles={[
          { id: 1, name: "super-admin", guard_name: "sanctum", permissions: [view], ...stamps },
          { id: 2, name: "attending", guard_name: "sanctum", permissions: [view], ...stamps },
          { id: 3, name: "observer", guard_name: "sanctum", permissions: [], ...stamps },
        ]}
      />,
    );

    expect(screen.queryByLabelText("fingerprint.view for super-admin")).not.toBeInTheDocument();
    await user.click(screen.getByLabelText("fingerprint.view for observer"));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(saved).toEqual({ 3: { permissions: ["fingerprint.view"] } }));
  });
});
