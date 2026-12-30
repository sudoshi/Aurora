import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, localIso, ok, paged, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import CalendarPage from "../CalendarPage";

const entry = (id: number, extra: object = {}) => ({
  id, title: `Entry ${id}`, time: localIso(2099, 6, 3, 14, 30), duration: 60, location: "Auditorium", category: "educational", description: null,
  created_by: 7, creator: { id: 7, name: "Ilse Marrow" }, team_members: [{ id: 9, name: "Roya Fenwicke", pivot: { role: "speaker" } }], patients: [], ...extra,
});
const signIn = (id: number, roles: string[] = []) => useAuthStore.setState({ user: { id, name: "Tester", email: "t@aurora.example", roles } as never, isAuthenticated: true });

beforeEach(() => signIn(7));
afterEach(() => resetStores());

describe("CalendarPage", () => {
  it("lists what is coming up, soonest first, and offers changes only on your own entries", async () => {
    const asked = route("get", "/api/events", () => paged([entry(1), entry(2, { created_by: 8, creator: { id: 8, name: "Orla Tevrin" } })]));
    renderWithProviders(<CalendarPage />, { initialRoute: "/calendar" });
    const rows = within(await screen.findByRole("list", { name: "Upcoming entries" })).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Wed, Jun 3, 20992:30 PMEntry 1Educational, 60 min, AuditoriumPeople: Roya Fenwicke (speaker)Added by Ilse Marrow");
    expect(screen.getByRole("button", { name: "Delete Entry 1" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit Entry 2" })).not.toBeInTheDocument();
    expect(asked[0].query).toMatchObject({ order: "asc", page: "1" });
    expect(asked[0].query.start_date).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Past" }));
    await userEvent.selectOptions(screen.getByLabelText("Category"), "research");
    await waitFor(() => expect(asked.at(-1)?.query).toMatchObject({ order: "desc", category: "research" }));
    expect(asked.at(-1)?.query.start_date).toBeUndefined();
  });

  it("adds an entry with people at the local time chosen", async () => {
    route("get", "/api/events", () => paged([]));
    route("get", "/api/people", () => ok([{ id: 9, name: "Roya Fenwicke" }]));
    const sent = route("post", "/api/events", (_s, n) => (n === 1 ? fail(422, "Invalid", { location: ["The location is too long."] }) : ok(entry(3), 201)));
    renderWithProviders(<CalendarPage />, { initialRoute: "/calendar" });
    expect(await screen.findByRole("heading", { name: "Nothing is coming up" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add entry" }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Title"), " Grand rounds ");
    fireEvent.change(dialog.getByLabelText("Date and time"), { target: { value: "2099-06-03T14:30" } });
    await userEvent.type(dialog.getByLabelText("Location"), "Auditorium");
    await userEvent.type(dialog.getByLabelText("Add a person (optional)"), "Roya");
    await userEvent.click(await dialog.findByRole("option", { name: "Roya Fenwicke" }));
    await userEvent.type(dialog.getByLabelText("Role of Roya Fenwicke"), "speaker");
    await userEvent.click(dialog.getByRole("button", { name: "Add entry" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("The location is too long.");
    await userEvent.click(dialog.getByRole("button", { name: "Add entry" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sent[1].body).toEqual({
      title: "Grand rounds", time: localIso(2099, 6, 3, 14, 30), duration: 60, location: "Auditorium", category: "clinical", description: null,
      team_members: [{ user_id: 9, role: "speaker" }],
    });
  });

  it("edits an entry without losing its people, and deletes only after confirmation", async () => {
    route("get", "/api/events", () => paged([entry(1, { category: "oncology" })]));
    const saved = route("put", "/api/events/1", () => ok(entry(1)));
    const removed = route("delete", "/api/events/1", () => ok(null));
    renderWithProviders(<CalendarPage />, { initialRoute: "/calendar" });
    await userEvent.click(await screen.findByRole("button", { name: "Edit Entry 1" }));
    await userEvent.type(screen.getByLabelText("Title"), " moved");
    await userEvent.click(screen.getByRole("button", { name: "Save entry" }));
    await waitFor(() => expect(saved[0]?.body).toMatchObject({ title: "Entry 1 moved", category: "oncology", time: localIso(2099, 6, 3, 14, 30), team_members: [{ user_id: 9, role: "speaker" }] }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Delete Entry 1" }));
    expect(removed).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(removed).toHaveLength(1));
  });

  it("offers a retry when the calendar cannot be loaded", async () => {
    route("get", "/api/events", (_s, n) => (n === 1 ? fail(500) : paged([entry(1)])));
    renderWithProviders(<CalendarPage />, { initialRoute: "/calendar" });
    await userEvent.click(await screen.findByRole("button", { name: /try again|retry/i }));
    expect(await screen.findByText("Entry 1")).toBeInTheDocument();
  });
});
