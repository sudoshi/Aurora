import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { localIso, route, type Sent } from "@/test/api";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import type { UserAuditEntry } from "../api/adminApi";
import UserAuditPage from "../pages/UserAuditPage";

function entry(overrides: Partial<UserAuditEntry> & { id: number }): UserAuditEntry {
  return { user_id: 3, user_name: "Imre Falk", user_email: "imre@synthetic.test", action: "login", feature: null, ip_address: "10.0.0.8", user_agent: null, metadata: null, occurred_at: localIso(2026, 3, 4, 8, 5), ...overrides };
}

const page = (data: UserAuditEntry[], meta = {}) => HttpResponse.json({ data, meta: { total: data.length, per_page: 50, current_page: 1, last_page: 1, ...meta } });

describe("UserAuditPage", () => {
  let calls: Sent[];

  beforeEach(() => {
    route("get", "/api/admin/users", () => HttpResponse.json({ data: [{ id: 3, name: "Imre Falk", email: "imre@synthetic.test", roles: [] }], current_page: 1, last_page: 1, per_page: 100, total: 1 }));
    route("get", "/api/admin/user-audit/summary", () => HttpResponse.json({
      logins_today: 4, active_users_week: 9, top_features: [{ feature: "patients.record", count: 17 }], recent_logins: [entry({ id: 90, user_name: null })],
    }));
    calls = route("get", "/api/admin/user-audit", ({ query }) => (query.action === "logout" ? page([]) : page([
      entry({ id: 1 }),
      entry({ id: 2, action: "phi.write", feature: "patients.record", metadata: { method: "POST", path: "api/patients/8/notes" } }),
      entry({ id: 3, user_id: null, user_name: null, action: "token.expired" }),
    ], { total: 120, last_page: 3, current_page: Number(query.page) })));
  });
  afterEach(() => { resetStores(); server.resetHandlers(); });

  it("describes each event in words, including one with no signed-in person", async () => {
    renderWithProviders(<UserAuditPage />);
    const table = await screen.findByRole("region", { name: "Audit log" });
    const write = (await within(table).findByText("Changed records")).closest("tr");
    expect(write).toHaveTextContent("POST api/patients/8/notes");
    expect(within(write as HTMLElement).getByRole("button", { name: "Patients: record" })).toBeInTheDocument();
    expect(within(table).getAllByText("Mar 4, 2026, 8:05 AM")).toHaveLength(3);
    expect(within(table).getByText("Token expired").closest("tr")).toHaveTextContent("Not signed in");
    expect(screen.getByText("Sign-ins today").parentElement).toHaveTextContent("4");
    expect(screen.getByRole("heading", { name: "Latest sign-ins" }).parentElement).toHaveTextContent("Deleted account");
  });

  it("turns filters into query parameters, returns to page 1 and clears them", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UserAuditPage />, { initialRoute: "/admin/user-audit?user=3&page=2" });
    await screen.findByText("120 events, page 2 of 3");
    expect(calls[0].query).toEqual({ user_id: "3", page: "2", per_page: "50" });

    await user.selectOptions(screen.getByLabelText("Action"), "Signed in");
    await waitFor(() => expect(calls.at(-1)?.query).toEqual({ user_id: "3", action: "login", page: "1", per_page: "50" }));

    await user.click(await screen.findByRole("button", { name: "Next" }));
    await waitFor(() => expect(calls.at(-1)?.query.page).toBe("2"));

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(screen.getByLabelText("Action")).toHaveValue(""));
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
  });

  it("filters by a feature from the summary and removes that filter with its chip", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UserAuditPage />);
    const summary = (await screen.findByRole("heading", { name: "Most used features" })).parentElement as HTMLElement;
    await user.click(await within(summary).findByRole("button", { name: "Patients: record" }));
    await waitFor(() => expect(calls.at(-1)?.query.feature).toBe("patients.record"));
    const chip = document.querySelector<HTMLButtonElement>(".filter-chip");
    expect(chip).toHaveTextContent("Patients: record");
    await user.click(chip as HTMLButtonElement);
    expect(document.querySelector(".filter-chip")).toBeNull();
  });

  it("tells an empty log from filters that match nothing", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UserAuditPage />);
    await screen.findByText("Changed records", { selector: "td" });
    await user.selectOptions(screen.getByLabelText("Action"), "Signed out");
    expect(await screen.findByText("No event matches these filters.")).toBeInTheDocument();
  });

  it("offers another try when the log fails", async () => {
    const user = userEvent.setup();
    route("get", "/api/admin/user-audit", (_, count) => (count === 1 ? HttpResponse.json({}, { status: 500 }) : page([])));
    renderWithProviders(<UserAuditPage />);
    expect(await screen.findByText("The audit log did not load.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /retry|try again/i }));
    expect(await screen.findByText("Nothing has been recorded yet.")).toBeInTheDocument();
  });
});
