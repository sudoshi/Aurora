import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { localIso, route, type Sent } from "@/test/api";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import UsersPage from "../pages/UsersPage";

const stamp = localIso(2026, 2, 3);
const role = (id: number, name: string) => ({ id, name, guard_name: "sanctum", created_at: stamp, updated_at: stamp });
const account = (overrides: Record<string, unknown>) => ({ id: 5, name: "Tamsin Rook", email: "tamsin@synthetic.test", phone: null, avatar: null, must_change_password: true, is_active: true, last_active_at: null, roles: ["fellow"], created_at: stamp, updated_at: stamp, ...overrides });

describe("UsersPage", () => {
  let lists: Sent[];
  beforeEach(() => {
    lists = route("get", "/api/admin/users", ({ query }) => HttpResponse.json({
      data: query.search === "zz" ? [] : [account({}), account({ id: 6, name: "Odo Marsh", email: "odo@synthetic.test", is_active: false, roles: ["fellow", "observer", "viewer", "admin"] }), account({ id: 7, name: "Pia Lund", roles: [] })],
      current_page: Number(query.page), last_page: 2, per_page: 20, total: 23,
    }));
    route("get", "/api/admin/users/roles", () => HttpResponse.json([role(1, "fellow"), role(2, "observer")]));
  });
  afterEach(() => { resetStores(); server.resetHandlers(); });

  it("summarises roles, inactive accounts and accounts never used", async () => {
    renderWithProviders(<UsersPage />);
    const odo = (await screen.findByRole("button", { name: "Odo Marsh" })).closest("tr");
    expect(odo).toHaveTextContent("Inactive");
    expect(odo).toHaveTextContent("fellow, observer and 2 more");
    const pia = screen.getByRole("button", { name: "Pia Lund" }).closest("tr");
    expect(pia).toHaveTextContent("Never");
    expect(pia).toHaveTextContent("None");
    expect(screen.getByText("23 accounts")).toBeInTheDocument();
  });

  it("sorts, pages, filters and searches on the server, returning to page 1", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsersPage />);
    await user.click(await screen.findByRole("button", { name: "Next" }));
    await screen.findByText("23 users, page 2 of 2");
    await user.click(screen.getByRole("button", { name: "Name" }));
    await waitFor(() => expect(lists.at(-1)?.query).toMatchObject({ page: "1", sort_by: "name", sort_dir: "desc" }));
    expect(screen.getByRole("columnheader", { name: "Name" })).toHaveAttribute("aria-sort", "descending");
    await user.click(screen.getByRole("button", { name: "Joined" }));
    await waitFor(() => expect(lists.at(-1)?.query).toMatchObject({ sort_by: "created_at", sort_dir: "asc" }));
    await user.selectOptions(screen.getByLabelText("Filter users by role"), "observer");
    await waitFor(() => expect(lists.at(-1)?.query.role).toBe("observer"));
    await user.type(screen.getByLabelText("Search users by name or email"), " zz ");
    expect(await screen.findByText("No account matches this search.")).toBeInTheDocument();
    expect(lists.at(-1)?.query).toMatchObject({ search: "zz", role: "observer", page: "1" });
  });

  it("edits an account without sending an empty password", async () => {
    const user = userEvent.setup();
    const puts = route("put", "/api/admin/users/5", () => HttpResponse.json(account({ name: "Tamsin Rook-Vale" })));
    renderWithProviders(<UsersPage />);
    await user.click(await screen.findByRole("button", { name: "Edit Tamsin Rook" }));
    await user.type(screen.getByLabelText("Full name"), "-Vale");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(puts[0].body).toEqual({ name: "Tamsin Rook-Vale", email: "tamsin@synthetic.test", roles: ["fellow"] });
  });

  it("deletes an account only after confirmation", async () => {
    const user = userEvent.setup();
    const deletes = route("delete", "/api/admin/users/6", () => new HttpResponse(null, { status: 204 }));
    renderWithProviders(<UsersPage />);
    await user.click(await screen.findByRole("button", { name: "Delete Odo Marsh" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Odo Marsh (odo@synthetic.test) is removed for good");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(deletes).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Delete Odo Marsh" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(deletes).toHaveLength(1);
  });

  describe("drawer", () => {
    let roles: string[];
    beforeEach(() => {
      roles = ["fellow"];
      route("get", "/api/admin/users/5", () => HttpResponse.json({ data: account({ roles: roles.map((name, id) => ({ id, name })), all_permissions: roles.length > 1 ? ["fingerprint.view"] : [] }) }));
      route("get", "/api/admin/users/5/audit", () => HttpResponse.json({ data: [{ id: 1, user_id: 5, user_name: null, action: "phi.access", feature: "imaging", occurred_at: localIso(2026, 2, 4, 11, 0) }], meta: { total: 1, per_page: 10, current_page: 1, last_page: 1 } }));
    });

    it("saves changed roles and shows the permissions they bring", async () => {
      const user = userEvent.setup();
      const puts = route("put", "/api/admin/users/5/roles", ({ body }) => { roles = (body as { roles: string[] }).roles; return HttpResponse.json(account({ roles })); });
      renderWithProviders(<UsersPage />);
      await user.click(await screen.findByRole("button", { name: "Tamsin Rook" }));
      const drawer = within(screen.getByRole("dialog", { name: "Tamsin Rook" }));
      expect(drawer.getByText("Must be changed at next sign-in")).toBeInTheDocument();
      expect(await drawer.findByText("Viewed records")).toBeInTheDocument();
      expect(drawer.getByRole("link", { name: "Full audit log" })).toHaveAttribute("href", "/admin/user-audit?user=5");
      const save = await drawer.findByRole("button", { name: "Save roles" });
      expect(save).toBeDisabled();
      expect(drawer.getByText("These roles carry no named permissions.")).toBeInTheDocument();
      await user.click(drawer.getByLabelText("observer"));
      await user.click(save);
      expect(await drawer.findByText("Saved")).toBeInTheDocument();
      expect(drawer.getByText("Permissions from these roles: fingerprint.view")).toBeInTheDocument();
      expect(puts.map(({ body }) => body)).toEqual([{ roles: ["fellow", "observer"] }]);
    });

    it("shows the refusal and clears it when the choice changes", async () => {
      const user = userEvent.setup();
      route("put", "/api/admin/users/5/roles", () => HttpResponse.json({ message: "Cannot remove super-admin from the only super-admin account." }, { status: 422 }));
      renderWithProviders(<UsersPage />);
      await user.click(await screen.findByRole("button", { name: "Tamsin Rook" }));
      const drawer = within(screen.getByRole("dialog"));
      await user.click(await drawer.findByLabelText("fellow"));
      await user.click(drawer.getByRole("button", { name: "Save roles" }));
      expect(await drawer.findByRole("alert")).toHaveTextContent("only super-admin account");
      await user.click(drawer.getByLabelText("observer"));
      expect(drawer.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});
