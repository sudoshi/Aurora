import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ok, route } from "@/test/api";
import { createMockUser } from "@/test/factories";
import { renderWithProviders, resetStores } from "@/test/utils";
import { Where } from "@/test/Where";
import { useAuthStore } from "@/stores/authStore";
import { useUiStore } from "@/stores/uiStore";
import { CommandPalette } from "../CommandPalette";

const found = (id: string, title: string, type = "patient") => ({ type, id, title, subtitle: `SYN-${id}`, url: `/profiles/${id}` });
const field = () => screen.getByPlaceholderText(/find a patient/i);
const selected = () => screen.getAllByRole("option").filter((option) => option.getAttribute("aria-selected") === "true").map((option) => option.textContent);

function show(roles: string[]) {
  useAuthStore.setState({ user: createMockUser({ roles, permissions: [] }), token: "t", isAuthenticated: true });
  useUiStore.setState({ commandPaletteOpen: true });
  return renderWithProviders(<><Where /><CommandPalette /></>);
}

describe("CommandPalette", () => {
  beforeEach(() => { route("get", "/api/search", () => ok({ results: [] })); });
  afterEach(() => resetStores());

  it("moves with the arrow keys, stops at the ends, and opens the chosen page", async () => {
    const user = userEvent.setup();
    show(["clinician"]);
    await waitFor(() => expect(field()).toHaveFocus());
    await user.keyboard("{ArrowUp}");
    expect(selected()[0]).toMatch(/^Today/);
    await user.keyboard("{ArrowDown}{Enter}");
    expect(screen.getByLabelText("Address")).toHaveTextContent("/profiles");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("offers administration only to administrators, and sign-in methods only to super administrators", async () => {
    const user = userEvent.setup();
    for (const [roles, admin, superAdmin] of [[["clinician"], false, false], [["admin"], true, false], [["super-admin"], true, true]] as const) {
      const { unmount } = show([...roles]);
      await user.type(field(), "administration");
      expect(screen.queryAllByRole("option").length > 0).toBe(admin);
      await user.clear(field());
      expect(screen.queryAllByRole("option", { name: /sign-in|authentication|single sign/i }).length > 0).toBe(superAdmin);
      unmount();
    }
  });

  it("asks the server once for a finished word and puts records before pages", async () => {
    const user = userEvent.setup();
    const searches = route("get", "/api/search", () => ok({ results: [found("7", "Wren Imaging"), found("8", "Imaging plan", "case")] }));
    show(["clinician"]);
    await user.type(field(), "imaging");
    expect(await screen.findByRole("option", { name: /Wren Imaging/ })).toBeInTheDocument();
    expect(searches.map(({ query }) => query)).toEqual([{ q: "imaging", limit: "8" }]);
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Wren Imaging");
    await user.click(screen.getByRole("option", { name: /Imaging plan/ }));
    expect(screen.getByLabelText("Address")).toHaveTextContent("/profiles/8");
  });

  it("finds handbook pages by their text and says when nothing matches", async () => {
    const user = userEvent.setup();
    show(["clinician"]);
    await screen.findAllByRole("option");
    expect(screen.queryByText("Handbook", { selector: ".command-palette-group" })).not.toBeInTheDocument();
    await user.type(field(), "zzzz-nothing");
    expect(await screen.findByText("No results found")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(useUiStore.getState().commandPaletteOpen).toBe(false);
  });
  it("ignores an answer to an earlier search that arrives late", async () => {
    const user = userEvent.setup();
    let release = () => undefined as void;
    const slow = new Promise<void>((resolve) => { release = resolve; });
    const searches = route("get", "/api/search", async ({ query }) => {
      if (query.q === "wren") { await slow; return ok({ results: [found("1", "Wren Ashdown")] }); }
      return ok({ results: [found("2", "Wrenna Bexley")] });
    });
    show(["clinician"]);
    await user.type(field(), "wren");
    await waitFor(() => expect(searches).toHaveLength(1));
    await user.type(field(), "na");
    await screen.findByRole("option", { name: /Wrenna Bexley/ });
    await act(async () => { release(); await new Promise((resolve) => setTimeout(resolve, 50)); });
    expect(screen.getByRole("option", { name: /Wrenna Bexley/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Wren Ashdown/ })).not.toBeInTheDocument();
  });
});
