import { afterEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { localIso, route } from "@/test/api";
import { createMockUser } from "@/test/factories";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import type { User } from "../api/adminApi";
import { AccountAccess } from "../components/AccountAccess";

const user: User = { id: 5, name: "Tamsin Rook", email: "t@synthetic.test", phone: null, avatar: null, must_change_password: false, is_active: true, last_active_at: null, roles: [], created_at: localIso(2026, 1, 1), updated_at: localIso(2026, 1, 1) };

describe("Account access", () => {
  afterEach(() => resetStores());

  it("deactivates only after confirmation and reports a refusal", async () => {
    const events = userEvent.setup();
    const puts = route("put", "/api/admin/users/5/active", (_, count) => (count === 1 ? HttpResponse.json({ message: "Cannot deactivate the only active super-admin account." }, { status: 422 }) : HttpResponse.json({ ...user, is_active: false })));
    renderWithProviders(<AccountAccess user={user} />);
    await events.click(screen.getByRole("button", { name: "Deactivate account" }));
    expect(screen.getByText(/signed out everywhere/)).toBeInTheDocument();
    await events.click(screen.getByRole("button", { name: "Cancel" }));
    expect(puts).toHaveLength(0);
    await events.click(screen.getByRole("button", { name: "Deactivate account" }));
    await events.click(screen.getByRole("button", { name: "Deactivate now" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("only active super-admin");
    expect(puts[0].body).toEqual({ is_active: false });
  });

  it("activates an inactive account and leaves the reader's own alone", async () => {
    const events = userEvent.setup();
    const puts = route("put", "/api/admin/users/5/active", () => HttpResponse.json(user));
    const { unmount } = renderWithProviders(<AccountAccess user={{ ...user, is_active: false }} />);
    await events.click(screen.getByRole("button", { name: "Activate account" }));
    await waitFor(() => expect(puts[0]?.body).toEqual({ is_active: true }));
    unmount();
    useAuthStore.setState({ user: createMockUser({ id: 5 }) });
    renderWithProviders(<AccountAccess user={user} />);
    expect(screen.getByText(/your own account/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
