import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import App from "@/App";
import { toast } from "@/components/ui/Toast";
import { navGroups } from "@/config/navigation";
import { queryClient } from "@/lib/query-client";
import { ok, route } from "@/test/api";
import { createMockUser } from "@/test/factories";
import { server } from "@/test/mocks/server";
import { resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { useUiStore } from "@/stores/uiStore";

const NO_PAGE = "There is no page at this address";

function open(path: string, roles: string[] | null = ["clinician"]) {
  if (roles) useAuthStore.setState({ user: createMockUser({ roles, permissions: [], must_change_password: false }), token: "t", isAuthenticated: true });
  window.history.pushState({}, "", path);
  return render(<App />);
}
const loaded = () => waitFor(() => expect(document.querySelector(".app-main main")?.textContent).toBeTruthy(), { timeout: 10_000 });

describe("App", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "");
    // The whole API is down unless a test says otherwise.
    server.use(http.all("/api/*", () => HttpResponse.json({ success: false, message: "Down" }, { status: 503 })));
  });
  afterEach(() => {
    queryClient.clear();
    resetStores();
    vi.unstubAllEnvs();
    window.history.pushState({}, "", "/");
  });

  it("sends a signed-out visitor to sign in", async () => {
    open("/cases/4", null);
    await waitFor(() => expect(window.location.pathname).toBe("/login"));
    expect(screen.queryByRole("navigation", { name: "Main navigation" })).not.toBeInTheDocument();
  });

  it("explains an unknown address and leads on from it", async () => {
    const user = userEvent.setup();
    open("/no-such-place");
    expect(await screen.findByRole("heading", { name: NO_PAGE })).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "See everything Aurora can do" }));
    await waitFor(() => expect(window.location.pathname).toBe("/capabilities"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: NO_PAGE })).not.toBeInTheDocument());
  });

  const destinations = [...navGroups.flatMap((group) => group.items.map((item) => item.path)), "/settings"];
  it.each(destinations)("reaches a page at %s, marks it in the navigation, and survives an API outage", async (path) => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    open(path, ["super-admin"]);
    await loaded();
    expect(screen.queryByRole("heading", { name: NO_PAGE })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Something went wrong" })).not.toBeInTheDocument();
    const current = within(screen.getByRole("navigation", { name: "Main navigation" })).getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.getAttribute("href"))).toEqual([path]);
    errors.mockRestore();
  }, 20_000);

  it.each(["/admin/auth-providers", "/admin/ai-providers", "/admin/roles"])("keeps %s out of an ordinary administrator's navigation and direct links", async (path) => {
    open(path, ["admin"]);
    await waitFor(() => expect(window.location.pathname).toBe("/"));
    expect(document.querySelector(`.nav-item[href="${path}"]`)).toBeNull();
    expect(document.querySelector('.nav-item[href="/admin/users"]')).toBeTruthy();
  });

  it("redirects an administrative deep link for a clinician", async () => {
    open("/admin/users", ["clinician"]);
    await waitFor(() => expect(window.location.pathname).toBe("/"));
  });

  it("answers the advertised shortcuts and shows waiting work in the navigation", async () => {
    const user = userEvent.setup();
    route("get", "/api/workspace/overview", () => ok({ counts: { patients: 1, open_cases: 0, upcoming_sessions: 3, open_decisions: 0, needs_my_vote: 2, open_follow_ups: 0, open_tasks: 0, new_alerts: 0, open_odysseys: 0, variants: 0, imaging_studies: 0, open_flags: 0 }, sessions: [], votes: [], tasks: [], follow_ups: [], alerts: [], activity: [] }));
    open("/settings");
    await loaded();
    const nav = within(screen.getByRole("navigation", { name: "Main navigation" }));
    expect(await nav.findByRole("link", { name: /Decisions ?2 ?waiting for your vote/ })).toBeInTheDocument();
    expect(nav.getByRole("link", { name: "Reanalysis alerts" })).toBeInTheDocument();
    expect(nav.queryByRole("group", { name: "Administration" })).not.toBeInTheDocument();
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.queryByRole("dialog", { name: "Command palette" })).not.toBeInTheDocument();
    await user.click(nav.getByRole("button", { name: "Collapse navigation" }));
    expect(nav.getByRole("button", { name: "Expand navigation" })).toBeInTheDocument();
    expect(localStorage.getItem("aurora-nav-collapsed")).toBe("true");
    act(() => useUiStore.setState({ navCollapsed: false }));
  });

  it("shows at most three messages, runs their action, and removes them", async () => {
    const user = userEvent.setup();
    open("/settings");
    await loaded();
    const undo = vi.fn();
    act(() => { toast.info("One"); toast.success("Two"); toast.warning("Three"); toast.error("Four", { label: "Undo", onClick: undo }); });
    expect(screen.queryByText("One")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalledOnce();
    expect(screen.queryByText("Four")).not.toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Dismiss" })[0]);
    expect(screen.queryByText("Two")).not.toBeInTheDocument();
    expect(screen.getByText("Three")).toBeInTheDocument();
  });

  it("switches the theme from the palette after it was chosen in settings", async () => {
    const { AppearanceTab } = await import("@/features/settings/components/AppearanceTab");
    useUiStore.setState({ theme: "night" });
    render(<AppearanceTab />);
    await userEvent.click(screen.getByRole("radio", { name: /^Day/ }));
    expect(document.documentElement.dataset.theme).toBe("day");
    act(() => useUiStore.getState().toggleTheme());
    expect(screen.getByRole("radio", { name: /^Night/ })).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe("night");
  });
});
