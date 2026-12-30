import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { route } from "@/test/api";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import RolesPage from "../pages/RolesPage";

const stamps = { guard_name: "sanctum", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };
const search = { id: 1, name: "fingerprint.search", guard_name: "sanctum" };
const view = { id: 2, name: "fingerprint.view", guard_name: "sanctum" };
const ROLES = [
  { id: 1, name: "super-admin", users_count: 1, permissions: [], ...stamps },
  { id: 2, name: "fellow", users_count: 3, permissions: [view], ...stamps },
  { id: 3, name: "site_coordinator", users_count: 2, permissions: [], ...stamps },
];

const row = async (name: string) => within((await screen.findByText(name)).closest("tr") as HTMLElement);

describe("RolesPage", () => {
  beforeEach(() => {
    route("get", "/api/admin/roles", () => HttpResponse.json(ROLES));
    route("get", "/api/admin/roles/permissions", () => HttpResponse.json({ fingerprint: [search, view] }));
  });
  afterEach(() => { resetStores(); server.resetHandlers(); });

  it("offers only the changes the server accepts for each role", async () => {
    renderWithProviders(<RolesPage />);
    const superAdmin = await row("super-admin");
    expect(superAdmin.getByText("Everything")).toBeInTheDocument();
    expect(superAdmin.queryByRole("button")).not.toBeInTheDocument();
    const fellow = await row("fellow");
    expect(fellow.getByText("fingerprint.view")).toBeInTheDocument();
    expect(fellow.getByRole("button", { name: "Edit fellow" })).toBeInTheDocument();
    expect(fellow.queryByRole("button", { name: "Delete fellow" })).not.toBeInTheDocument();
    expect((await row("site_coordinator")).getByRole("button", { name: "Delete site_coordinator" })).toBeInTheDocument();
  });

  it("creates a role with a trimmed name and the ticked permissions", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/admin/roles", () => HttpResponse.json(ROLES[2], { status: 201 }));
    renderWithProviders(<RolesPage />);
    await screen.findByText("fellow");
    await user.click(screen.getByRole("button", { name: "New role" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Save role" })).toBeDisabled();
    await user.type(dialog.getByLabelText("Name"), " trial_nurse ");
    await user.click(dialog.getByLabelText("Search"));
    await user.click(dialog.getByLabelText("View"));
    await user.click(dialog.getByLabelText("Search"));
    await user.click(dialog.getByRole("button", { name: "Save role" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(posts.map(({ body }) => body)).toEqual([{ name: "trial_nurse", permissions: ["fingerprint.view"] }]);
  });

  it("locks the name of a built-in role and keeps the dialog open when the server refuses", async () => {
    const user = userEvent.setup();
    const puts = route("put", "/api/admin/roles/2", () => HttpResponse.json({ message: "That permission does not exist." }, { status: 422 }));
    renderWithProviders(<RolesPage />);
    await user.click((await row("fellow")).getByRole("button", { name: "Edit fellow" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByLabelText("Name")).toBeDisabled();
    expect(dialog.getByLabelText("View")).toBeChecked();
    await user.click(dialog.getByLabelText("Search"));
    await user.click(dialog.getByRole("button", { name: "Save role" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("That permission does not exist.");
    expect(puts[0].body).toEqual({ name: "fellow", permissions: ["fingerprint.view", "fingerprint.search"] });
  });

  it("says how many people lose access before it deletes a role", async () => {
    const user = userEvent.setup();
    const deletes = route("delete", "/api/admin/roles/3", () => new HttpResponse(null, { status: 204 }));
    renderWithProviders(<RolesPage />);
    await user.click(await screen.findByRole("button", { name: "Delete site_coordinator" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/2 people lose the access it gives/)).toBeInTheDocument();
    expect(deletes).toHaveLength(0);
    await user.click(dialog.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(deletes).toHaveLength(1);
  });

  it("asks for both lists again when one of them failed", async () => {
    const user = userEvent.setup();
    route("get", "/api/admin/roles/permissions", (_, count) => (count === 1 ? HttpResponse.json({}, { status: 500 }) : HttpResponse.json({ fingerprint: [view] })));
    renderWithProviders(<RolesPage />);
    expect(await screen.findByText("The roles did not load.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New role" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /retry|try again/i }));
    expect(await screen.findByText("fellow")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Permissions" }));
    expect(screen.getByLabelText("fingerprint.view for fellow")).toBeChecked();
  });
});
