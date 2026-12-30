import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { fail, localIso, ok, route } from "@/test/api";
import { createMockUser } from "@/test/factories";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import AdminDashboardPage from "../pages/AdminDashboardPage";

const settings = { default_sql_dialect: "postgresql", available_dialects: [{ value: "postgresql", label: "PostgreSQL" }, { value: "duckdb", label: "DuckDB" }], updated_at: null };
const as = (role: string) => useAuthStore.setState({ user: createMockUser({ roles: [role] }), isAuthenticated: true });

describe("AdminDashboardPage", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "");
    route("get", "/api/admin/users", () => HttpResponse.json({ data: [], current_page: 1, last_page: 1, per_page: 1, total: 28 }));
    route("get", "/api/admin/system-health", () => HttpResponse.json({ checked_at: localIso(2026, 1, 1), services: [{ key: "a", name: "A", status: "down", message: "" }, { key: "b", name: "B", status: "unknown", message: "" }] }));
    route("get", "/api/app-settings", () => ok(settings));
    route("get", "/api/beacon/info", () => HttpResponse.json({}, { status: 404 }));
  });
  afterEach(() => { vi.unstubAllEnvs(); resetStores(); server.resetHandlers(); });

  it("hides super-admin areas from an admin and does not request their data", async () => {
    as("admin");
    const roles = route("get", "/api/admin/roles", () => HttpResponse.json([]));
    const ai = route("get", "/api/admin/ai-providers", () => HttpResponse.json([]));
    renderWithProviders(<AdminDashboardPage />);
    expect(await screen.findByRole("link", { name: /^28 ?Accounts$/ })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /^1 ?Services needing attention$/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Audit log" })).toBeInTheDocument();
    for (const name of ["Roles and permissions", "Sign-in providers", "AI providers"]) expect(screen.queryByRole("heading", { name })).not.toBeInTheDocument();
    expect(await screen.findByLabelText("Default SQL dialect")).toBeDisabled();
    expect(screen.getByText(/Only a super-admin can change this/)).toBeInTheDocument();
    expect([...roles, ...ai]).toEqual([]);
  });

  it("names the active AI provider and saves the dialect for a super-admin", async () => {
    const user = userEvent.setup();
    as("super-admin");
    route("get", "/api/admin/roles", () => HttpResponse.json([{ id: 1 }, { id: 2 }]));
    route("get", "/api/admin/ai-providers", () => HttpResponse.json([{ provider_type: "openai", display_name: "OpenAI", is_active: false }, { provider_type: "ollama", display_name: "Ollama", is_active: true }]));
    const patches = route("patch", "/api/app-settings", () => ok({ ...settings, default_sql_dialect: "duckdb", updated_at: localIso(2026, 6, 7, 10, 15) }));
    renderWithProviders(<AdminDashboardPage />);
    expect(await screen.findByRole("link", { name: /^Ollama ?Active AI provider$/ })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /^2 ?Roles$/ })).toBeInTheDocument();
    await user.selectOptions(await screen.findByLabelText("Default SQL dialect"), "DuckDB");
    expect(await screen.findByText(/Last changed Jun 7, 2026, 10:15 AM/)).toBeInTheDocument();
    expect(screen.getByLabelText("Default SQL dialect")).toHaveValue("duckdb");
    expect(patches[0].body).toEqual({ default_sql_dialect: "duckdb" });
  });

  it("keeps the old dialect and says why when the change is refused", async () => {
    const user = userEvent.setup();
    as("super-admin");
    route("get", "/api/admin/roles", () => HttpResponse.json([]));
    route("get", "/api/admin/ai-providers", () => HttpResponse.json([]));
    route("patch", "/api/app-settings", () => fail(422, "Dialect not supported."));
    renderWithProviders(<AdminDashboardPage />);
    await user.selectOptions(await screen.findByLabelText("Default SQL dialect"), "DuckDB");
    expect(await screen.findByRole("alert")).toHaveTextContent("Dialect not supported.");
    expect(screen.getByLabelText("Default SQL dialect")).toHaveValue("postgresql");
    expect(screen.getByRole("link", { name: /^None ?Active AI provider$/ })).toBeInTheDocument();
  });

  it("reads a 404 from Beacon as switched off, and shows its identity when on", async () => {
    as("admin");
    const { unmount } = renderWithProviders(<AdminDashboardPage />);
    expect(await screen.findByText("BEACON_ENABLED")).toBeInTheDocument();
    unmount();
    route("get", "/api/beacon/info", () => HttpResponse.json({ response: { id: "test.aurora.beacon", name: "Fenwick Beacon", apiVersion: "v2.0.0", organization: { id: "fen", name: "Fenwick Institute" } } }));
    renderWithProviders(<AdminDashboardPage />);
    expect(await screen.findByText("Fenwick Beacon")).toBeInTheDocument();
    expect(screen.getByText("Fenwick Institute")).toBeInTheDocument();
  });

  it("does not ask for Beacon in the synthetic beta", async () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");
    as("admin");
    const beacon = route("get", "/api/beacon/info", () => HttpResponse.json({}, { status: 403 }));
    renderWithProviders(<AdminDashboardPage />);
    expect(await screen.findByText(/Both are off in the synthetic beta/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Default SQL dialect")).toBeInTheDocument());
    expect(beacon).toHaveLength(0);
  });
});
