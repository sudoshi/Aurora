import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { fetchUser, fetchUsers } from "../api/adminApi";
import { UserModal } from "../components/UserModal";
import UsersPage from "../pages/UsersPage";

const ROLES = [
  { id: 1, name: "admin", guard_name: "web", created_at: "2026-01-01", updated_at: "2026-01-01" },
  { id: 2, name: "clinician", guard_name: "web", created_at: "2026-01-01", updated_at: "2026-01-01" },
];

describe("Admin user create, detail envelope, and role handling", () => {
  afterEach(() => {
    resetStores();
    server.resetHandlers();
  });

  it("sends send_temp_password: false explicitly when admin supplies an initial password", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    let capturedBody: Record<string, unknown> | null = null;

    server.use(
      http.post("/api/admin/users", async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            id: 42,
            name: capturedBody.name,
            email: capturedBody.email,
            phone: null,
            avatar: null,
            must_change_password: false,
            is_active: true,
            last_active_at: null,
            roles: capturedBody.roles,
            created_at: "2026-12-29T10:00:00Z",
            updated_at: "2026-12-29T10:00:00Z",
          },
          { status: 201 },
        );
      }),
    );

    renderWithProviders(<UserModal user={null} roles={ROLES} onClose={onClose} />);

    await user.type(screen.getByLabelText(/full name/i), "Dr. Test Clinician");
    await user.type(screen.getByLabelText(/email/i), "clinician@synthetic.local");
    await user.type(screen.getByLabelText(/password/i), "InitialPass9");
    await user.click(screen.getByLabelText("clinician"));
    await user.click(screen.getByRole("button", { name: /create user/i }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });

    expect(capturedBody).toEqual({
      name: "Dr. Test Clinician",
      email: "clinician@synthetic.local",
      password: "InitialPass9",
      send_temp_password: false,
      roles: ["clinician"],
    });
  });

  it("unwraps { data } envelope on GET /api/admin/users/:id and normalizes Spatie role objects to string[]", async () => {
    server.use(
      http.get("/api/admin/users/7", () =>
        HttpResponse.json({
          data: {
            id: 7,
            name: "Dr. Patel",
            email: "patel@aurora.local",
            phone: null,
            avatar: null,
            must_change_password: false,
            is_active: true,
            last_active_at: "2026-12-29T09:00:00Z",
            roles: [
              { id: 1, name: "admin", guard_name: "web", permissions: [] },
              { id: 2, name: "clinician", guard_name: "web", permissions: [] },
            ],
            all_permissions: ["cases.view", "users.manage"],
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-12-29T09:00:00Z",
          },
        }),
      ),
      http.get("/api/admin/users", () =>
        HttpResponse.json({
          data: [
            {
              id: 7,
              name: "Dr. Patel",
              email: "patel@aurora.local",
              phone: null,
              avatar: null,
              must_change_password: false,
              is_active: true,
              last_active_at: null,
              roles: [{ id: 1, name: "admin" }],
              created_at: "2026-01-01T00:00:00Z",
              updated_at: "2026-12-29T09:00:00Z",
            },
          ],
          current_page: 1,
          last_page: 1,
          per_page: 20,
          total: 1,
        }),
      ),
    );

    const detail = await fetchUser(7);
    expect(detail.id).toBe(7);
    expect(detail.roles).toEqual(["admin", "clinician"]);
    expect(detail.all_permissions).toEqual(["cases.view", "users.manage"]);

    const list = await fetchUsers();
    expect(list.data[0].roles).toEqual(["admin"]);
  });

  it("shows error alert when delete user is rejected (e.g. last super-admin 422)", async () => {
    const user = userEvent.setup();

    server.use(
      http.get("/api/admin/users", () =>
        HttpResponse.json({
          data: [
            {
              id: 1,
              name: "Root Admin",
              email: "root@aurora.local",
              phone: null,
              avatar: null,
              must_change_password: false,
              is_active: true,
              last_active_at: null,
              roles: ["super-admin"],
              created_at: "2026-01-01T00:00:00Z",
              updated_at: "2026-01-01T00:00:00Z",
            },
          ],
          current_page: 1,
          last_page: 1,
          per_page: 20,
          total: 1,
        }),
      ),
      http.get("/api/admin/users/roles", () => HttpResponse.json(ROLES)),
      http.delete("/api/admin/users/1", () =>
        HttpResponse.json(
          { message: "Cannot delete the only super-admin account." },
          { status: 422 },
        ),
      ),
    );

    renderWithProviders(<UsersPage />);

    const deleteBtn = await screen.findByRole("button", { name: /delete root admin/i });
    await user.click(deleteBtn);
    await user.click(screen.getByRole("button", { name: /^delete$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /cannot delete the only super-admin account/i,
    );
  });
});
