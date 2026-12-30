import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { route } from "@/test/api";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import AiProvidersPage from "../pages/AiProvidersPage";
import AuthProvidersPage from "../pages/AuthProvidersPage";

const provider = (type: string, name: string, extra = {}) => ({ provider_type: type, display_name: name, model: "model-a", is_enabled: true, is_active: false, settings: {}, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", ...extra });
const card = async (name: string) => within((await screen.findByRole("heading", { name })).closest("li") as HTMLElement);

describe("AI and sign-in provider pages", () => {
  beforeEach(() => vi.stubEnv("VITE_SYNTHETIC_BETA", ""));
  afterEach(() => { vi.unstubAllEnvs(); resetStores(); server.resetHandlers(); });

  it("says where each provider processes data and moves the active mark", async () => {
    const user = userEvent.setup();
    let active = "ollama";
    route("get", "/api/admin/ai-providers", () => HttpResponse.json([provider("ollama", "Ollama", { is_active: active === "ollama" }), provider("mistral", "Mistral", { is_active: active === "mistral" })]));
    const posts = route("post", "/api/admin/ai-providers/:type/:action", () => { active = "mistral"; return HttpResponse.json({}); });
    renderWithProviders(<AiProvidersPage />);
    const mistral = await card("Mistral");
    expect(mistral.getByText(/European Union, model-a/)).toBeInTheDocument();
    expect((await card("Ollama")).getByText(/Runs on your own server/)).toBeInTheDocument();
    await user.click(mistral.getByRole("button", { name: "Configure for Mistral" }));
    await user.click(mistral.getByRole("button", { name: "Make active" }));
    expect(await mistral.findByRole("button", { name: "Currently active" })).toBeDisabled();
    expect(posts[0].path).toBe("/api/admin/ai-providers/mistral/activate");
  });

  it("switches a provider off, sends the server address, and shows both test outcomes", async () => {
    const user = userEvent.setup();
    route("get", "/api/admin/ai-providers", () => HttpResponse.json([provider("ollama", "Ollama", { is_active: true })]));
    const puts = route("put", "/api/admin/ai-providers/ollama", () => HttpResponse.json({}));
    const posts = route("post", "/api/admin/ai-providers/ollama/:action", ({ path }, count) => {
      if (path.endsWith("disable")) return HttpResponse.json({});
      return HttpResponse.json(count === 2 ? { success: true, message: "Ollama is reachable.", details: { models: ["m1", "m2"] } } : { success: false, message: "Ollama returned HTTP 502." });
    });
    renderWithProviders(<AiProvidersPage />);
    const ollama = await card("Ollama");
    await user.click(ollama.getByRole("switch", { name: "Enable Ollama" }));
    await waitFor(() => expect(posts.map(({ path }) => path)).toEqual(["/api/admin/ai-providers/ollama/disable"]));
    await user.type(ollama.getByLabelText("Ollama server address"), "http://models.test:11434");
    await user.click(ollama.getByRole("button", { name: "Save settings" }));
    expect(await ollama.findByText("Saved")).toBeInTheDocument();
    expect(puts[0].body).toEqual({ model: "model-a", settings: { base_url: "http://models.test:11434" } });
    await user.click(ollama.getByRole("button", { name: "Test connection" }));
    expect(await ollama.findByText("Ollama is reachable.")).toBeInTheDocument();
    expect(ollama.getByText("m1, m2")).toBeInTheDocument();
    await user.click(ollama.getByRole("button", { name: "Test connection" }));
    expect(await ollama.findByText("Ollama returned HTTP 502.")).toBeInTheDocument();
  });

  it("lets nothing be changed in the synthetic beta", async () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");
    route("get", "/api/admin/ai-providers", () => HttpResponse.json([provider("ollama", "Ollama", { is_active: true })]));
    renderWithProviders(<AiProvidersPage />);
    const ollama = await card("Ollama");
    expect(ollama.getByRole("switch")).toBeDisabled();
    expect(ollama.getByLabelText("Ollama model")).toBeDisabled();
    for (const name of ["Save settings", "Test connection", "Currently active"]) expect(ollama.getByRole("button", { name })).toBeDisabled();
  });

  it("shows the connected model and today's use in the synthetic beta", async () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");
    vi.stubEnv("VITE_AI_CONNECTED", "true");
    route("get", "/api/admin/ai-providers", () => HttpResponse.json([]));
    route("get", "/api/ai/usage", () => HttpResponse.json({ provider: "gemini", model: "gemini-test", requests: 12, tokens: 3400, request_limit: 500, token_limit: 2000000 }));
    renderWithProviders(<AiProvidersPage />);
    const panel = await screen.findByRole("region", { name: "Connected model" });
    await waitFor(() => expect(panel).toHaveTextContent("12 of 500 requests and 3,400 of 2,000,000 tokens used today"));
    expect(panel).toHaveTextContent("gemini-test");
  });

  it("orders sign-in providers by priority and tests only those the server can test", async () => {
    const user = userEvent.setup();
    route("get", "/api/admin/auth-providers", () => HttpResponse.json([
      { ...provider("saml2", "SAML"), priority: 2, settings: { entity_id: "aurora" } },
      { ...provider("ldap", "Directory"), is_enabled: false, priority: 1, settings: { port: 389, attributes: { email: "mail" } } },
    ]));
    const posts = route("post", "/api/admin/auth-providers/ldap/:action", ({ path }) => (path.endsWith("test") ? HttpResponse.json({ message: "The LDAP extension is missing." }, { status: 422 }) : HttpResponse.json({})));
    const puts = route("put", "/api/admin/auth-providers/ldap", () => HttpResponse.json({}));
    renderWithProviders(<AuthProvidersPage />);
    const ldap = await card("Directory");
    expect(screen.getAllByRole("switch").map((item) => item.getAttribute("aria-label"))).toEqual(["Enable Directory", "Enable SAML"]);
    await user.click(ldap.getByRole("switch"));
    await user.click(ldap.getByRole("button", { name: "Configure for Directory" }));
    await user.clear(ldap.getByLabelText("Port"));
    await user.type(ldap.getByLabelText("Port"), "636");
    await user.type(ldap.getByLabelText("Attributes: email"), "Primary");
    await user.click(ldap.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(puts[0]?.body).toEqual({ settings: { port: 636, attributes: { email: "mailPrimary" } } }));
    await user.click(ldap.getByRole("button", { name: "Test connection" }));
    expect(await ldap.findByRole("alert")).toHaveTextContent("The LDAP extension is missing.");
    expect(posts.map(({ path }) => path.split("/").at(-1))).toEqual(["enable", "test"]);
    const saml = await card("SAML");
    await user.click(saml.getByRole("button", { name: "Configure for SAML" }));
    expect(saml.queryByRole("button", { name: "Test connection" })).not.toBeInTheDocument();
  });
});
