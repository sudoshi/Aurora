import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { fail, localIso, ok, paged, route } from "@/test/api";
import { createMockUser } from "@/test/factories";
import { renderWithProviders, resetStores } from "@/test/utils";
import { Where } from "@/test/Where";
import { useAuthStore } from "@/stores/authStore";
import SessionDetailPage from "../SessionDetailPage";

const agendaCase = (id: number, title: string, order: number, overrides: object = {}) => ({
  id: id + 500, session_id: 10, case_id: id, order, time_allotted_minutes: 20, status: "pending", presenter_id: null, presenter: null,
  clinical_case: { id, title, urgency: "routine", clinical_question: null }, ...overrides,
});
const person = (id: number, name: string, overrides: object = {}) => ({
  id: id + 700, session_id: 10, user_id: id, role: "reviewer", joined_at: null, left_at: null, user: { id, name }, ...overrides,
});
const session = {
  id: 10, title: "Sarcoma board", description: null, session_type: "tumor_board", status: "scheduled", scheduled_at: localIso(2026, 7, 10, 14),
  started_at: null, ended_at: null, duration_minutes: 30, created_by: 42, notes: "Old note", creator: { id: 42, name: "Mara Quill" },
  participants: [person(5, "Odil Fenn", { joined_at: localIso(2026, 7, 1) }), person(6, "Teska Rowe", { left_at: localIso(2026, 7, 2) })],
  // The API returns the agenda unsorted.
  session_cases: [agendaCase(2, "Second case", 2), agendaCase(1, "First case", 1)],
};

function show(overrides: object = {}, userId = 42, roles = ["clinical-reviewer"]) {
  useAuthStore.setState({ user: createMockUser({ id: userId, name: "Mara Quill", roles, permissions: [] }), token: "t", isAuthenticated: true });
  const current = { value: { ...session, ...overrides } };
  route("get", "/api/sessions/10", () => ok(current.value));
  renderWithProviders(<><Where /><Routes><Route path="/sessions/:id" element={<SessionDetailPage />} /><Route path="/sessions" element={<p>All sessions</p>} /></Routes></>, { initialRoute: "/sessions/10" });
  return current;
}

describe("Running a session", () => {
  beforeEach(() => {
    route("get", "/api/cases", () => paged([
      { id: 1, title: "First case", status: "active" }, { id: 8, title: "Closed case", status: "closed" }, { id: 9, title: "New case", status: "active" },
    ]));
    route("get", "/api/decisions/dashboard", () => paged([]));
  });
  afterEach(() => resetStores());

  it("orders the agenda, warns when it is too long, and sends the whole new order", async () => {
    const user = userEvent.setup();
    const puts = route("put", "/api/sessions/10/cases/reorder", () => fail(422, "Provide each case from the current agenda exactly once."));
    show();
    const agenda = within(await screen.findByRole("region", { name: "Agenda" }));
    expect(agenda.getAllByRole("link").map((link) => link.textContent)).toEqual(["First case", "Second case"]);
    expect(agenda.getByText("40 of 30 minutes allotted, more than the session holds")).toBeInTheDocument();
    expect(agenda.getByRole("button", { name: "Move First case up" })).toBeDisabled();
    expect(agenda.getByRole("button", { name: "Move Second case down" })).toBeDisabled();
    await user.click(agenda.getByRole("button", { name: "Move Second case up" }));
    expect(await agenda.findByRole("alert")).toHaveTextContent("Provide each case from the current agenda exactly once.");
    expect(puts[0].body).toEqual({ case_ids: [2, 1] });
  });

  it("offers only open cases that are not on the agenda, and adds one at the end", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/sessions/10/cases", () => ok(agendaCase(9, "New case", 3), 201));
    show();
    const choice = await screen.findByLabelText("Select case to attach to agenda");
    await within(choice).findByRole("option", { name: "New case" });
    expect(within(choice).getAllByRole("option").map((option) => option.textContent)).toEqual(["Choose a case", "New case"]);
    await user.selectOptions(choice, "New case");
    fireEvent.change(screen.getByLabelText("Minutes allotted"), { target: { value: "25" } });
    await user.click(screen.getByRole("button", { name: "Add case" }));
    await waitFor(() => expect(posts[0].body).toEqual({ case_id: 9, order: 3, time_allotted_minutes: 25 }));
  });

  it("saves status, presenter and valid minutes of an agenda item", async () => {
    const user = userEvent.setup();
    const patches = route("patch", "/api/sessions/10/cases/501", () => ok(agendaCase(1, "First case", 1)));
    show();
    await user.selectOptions(await screen.findByLabelText("Status of First case"), "Presenting");
    const presenter = screen.getByLabelText("Presenter of First case");
    // Someone who left cannot be chosen to present.
    expect(within(presenter).getAllByRole("option").map((option) => option.textContent)).toEqual(["Not set", "Odil Fenn"]);
    await user.selectOptions(presenter, "Odil Fenn");
    const minutes = screen.getByLabelText("Minutes for First case");
    fireEvent.change(minutes, { target: { value: "500" } });
    fireEvent.blur(minutes);
    expect(minutes).toHaveValue(20);
    fireEvent.change(minutes, { target: { value: "12" } });
    fireEvent.blur(minutes);
    await waitFor(() => expect(patches.map(({ body }) => body)).toEqual([{ status: "presenting" }, { presenter_id: 5 }, { time_allotted_minutes: 12 }]));
  });

  it("removes a case by its place on the agenda, not by its case number", async () => {
    const user = userEvent.setup();
    const deletes = route("delete", "/api/sessions/10/cases/:item", () => ok(null));
    show();
    await user.click(await screen.findByRole("button", { name: "Remove Second case from agenda" }));
    await waitFor(() => expect(deletes[0].path).toBe("/api/sessions/10/cases/502"));
  });

  it("starts, then ends after a confirmation", async () => {
    const user = userEvent.setup();
    const current = show();
    route("post", "/api/sessions/10/start", () => { current.value = { ...current.value, status: "live" }; return ok(current.value); });
    route("post", "/api/sessions/10/end", (_, count) => {
      if (count === 1) return fail(422, "Only live sessions can be ended");
      current.value = { ...current.value, status: "completed" };
      return ok(current.value);
    });
    await user.click(await screen.findByRole("button", { name: "Start session" }));
    await user.click(await screen.findByRole("button", { name: "End session" }));
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    const dialog = within(screen.getByRole("dialog", { name: "End session" }));
    await user.click(dialog.getByRole("button", { name: "End session" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Only live sessions can be ended");
    await user.click(dialog.getByRole("button", { name: "End session" }));
    expect(await screen.findByRole("note")).toHaveTextContent("locked because this session is completed");
    // The list of a finished session includes those who left early.
    expect(screen.getByText("Teska Rowe")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Invite" })).not.toBeInTheDocument();
  });

  it("cancels, and deletes back to the list, only when confirmed", async () => {
    const user = userEvent.setup();
    const current = show();
    const cancels = route("post", "/api/sessions/10/cancel", () => { current.value = { ...current.value, status: "cancelled" }; return ok(current.value); });
    const deletes = route("delete", "/api/sessions/10", () => ok(null));
    await user.click(await screen.findByRole("button", { name: "Cancel session" }));
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(cancels).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Cancel session" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel session" }));
    expect(await screen.findByRole("note")).toHaveTextContent("this session is cancelled");
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(deletes).toHaveLength(0);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete session" }));
    expect(await screen.findByText("All sessions")).toBeInTheDocument();
    expect(screen.getByLabelText("Address")).toHaveTextContent("/sessions");
  });

  it("lets an invited person join and leave", async () => {
    const user = userEvent.setup();
    const current = show({ participants: [person(8, "Mara Quill")] }, 8);
    const joins = route("post", "/api/sessions/10/join", () => { current.value = { ...current.value, participants: [person(8, "Mara Quill", { joined_at: localIso(2026, 7, 10) })] }; return ok(null, 201); });
    const leaves = route("post", "/api/sessions/10/leave", () => fail(404, "Not a participant in this session"));
    expect(await screen.findByText("Reviewer, invited")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Join" }));
    await user.click(await screen.findByRole("button", { name: "Leave" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Not a participant in this session");
    expect([joins.length, leaves.length]).toEqual([1, 1]);
  });

  it("invites a colleague found by name, asking the server once per pause", async () => {
    const user = userEvent.setup();
    const searches = route("get", "/api/people", () => ok([{ id: 21, name: "Runa Oake" }, { id: 23, name: "Runar Beck" }]));
    const posts = route("post", "/api/sessions/10/participants", () => ok(person(23, "Runar Beck"), 201));
    show();
    await user.click(await screen.findByRole("button", { name: "Invite" }));
    const dialog = within(screen.getByRole("dialog", { name: "Invite participant" }));
    expect(dialog.getByRole("button", { name: "Invite" })).toBeDisabled();
    await user.type(dialog.getByRole("combobox", { name: "Person" }), "runa");
    expect((await dialog.findAllByRole("option", { name: /Runa/ })).map((option) => option.textContent)).toEqual(["Runa Oake", "Runar Beck"]);
    expect(searches.map((sent) => sent.query)).toEqual([{ q: "runa" }]);
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    await user.selectOptions(dialog.getByLabelText("Role"), "Observer");
    await user.click(dialog.getByRole("button", { name: "Invite" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(posts[0].body).toEqual({ user_id: 23, role: "observer" });
  });

  it("removes a participant, and says why when the server refuses", async () => {
    const user = userEvent.setup();
    const deletes = route("delete", "/api/sessions/10/participants/5", () => fail(422, "The session is closed."));
    show({ session_cases: [] }, 1, ["admin"]);
    await user.click(await screen.findByRole("button", { name: "Remove Odil Fenn" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The session is closed.");
    expect(deletes).toHaveLength(1);
  });

  it("clears the notes with null", async () => {
    const user = userEvent.setup();
    const puts = route("put", "/api/sessions/10", () => ok({ ...session, notes: null }));
    show();
    await user.click(await screen.findByRole("button", { name: "Edit notes" }));
    await user.clear(screen.getByLabelText("Session notes"));
    await user.click(screen.getByRole("button", { name: "Save notes" }));
    await waitFor(() => expect(screen.queryByLabelText("Session notes")).not.toBeInTheDocument());
    expect(puts[0].body).toEqual({ notes: null });
  });

  it("withholds the proposal form for a missing case or an observer", async () => {
    const user = userEvent.setup();
    route("get", "/api/cases/2", () => fail(403));
    route("get", "/api/cases/1", () => ok({
      id: 1, patient_id: null, title: "First case", team_members: [{ user_id: 42, role: "observer" }],
    }));
    show();
    await user.click(await screen.findByRole("button", { name: "Propose decision" }));
    const picker = screen.getByLabelText("Case");
    expect(picker).toHaveFocus();
    expect(picker).toHaveDisplayValue("Choose a case");
    expect(screen.queryByLabelText("Recommendation")).toBeNull();
    await user.selectOptions(picker, "Second case");
    expect(await screen.findByText("The linked case could not be verified.")).toBeVisible();
    expect(screen.queryByLabelText("Recommendation")).toBeNull();
    await user.selectOptions(screen.getByLabelText("Case"), "First case");
    expect(await screen.findByText(/observers cannot propose/i)).toBeVisible();
    expect(screen.queryByLabelText("Recommendation")).toBeNull();
  });

  it("keeps an in-progress draft on its case and restores the proposal control on cancel", async () => {
    const user = userEvent.setup();
    route("get", "/api/cases/:id", ({ path }) => ok({ id: Number(path.split("/").pop()), title: "Case", patient_id: null, team_members: [] }));
    show();
    await user.click(await screen.findByRole("button", { name: "Propose decision" }));
    const picker = screen.getByLabelText("Case");
    await user.selectOptions(picker, "First case");
    await user.type(await screen.findByLabelText("Recommendation"), "Draft for the first case");
    expect(picker).toBeDisabled();
    expect(picker).toHaveAccessibleDescription(/Cancel the draft/);
    await user.selectOptions(picker, "Second case");
    expect(picker).toHaveDisplayValue("First case");
    expect(screen.getByLabelText("Recommendation")).toHaveValue("Draft for the first case");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Propose decision" })).toHaveFocus();
    await user.keyboard("{Enter}");
    await user.selectOptions(screen.getByLabelText("Case"), "Second case");
    expect(await screen.findByLabelText("Recommendation")).toHaveValue("");
  });

  it("withholds an agenda that refers to a different case", async () => {
    show({ session_cases: [agendaCase(1, "First case", 1, { case_id: 2 })] });
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load this session");
    expect(screen.queryByRole("button", { name: "Propose decision" })).not.toBeInTheDocument();
  });

  it("proposes a decision for the case being presented and records it against the session", async () => {
    const user = userEvent.setup();
    route("get", "/api/cases/:id", ({ path }) => ok({ id: Number(path.split("/").pop()), title: "Case", patient_id: 6, patient: { id: 6, mrn: "SESSION-6", first_name: "Sam", last_name: "Example" }, template: null, team_members: [] }));
    const posts = route("post", "/api/cases/2/decisions", () => ok({ id: 1 }, 201));
    show({ status: "live", session_cases: [agendaCase(1, "First case", 1), agendaCase(2, "Second case", 2, { status: "presenting" })] });
    await user.click(await screen.findByRole("button", { name: "Propose decision" }));
    expect(screen.getByLabelText("Case")).toHaveDisplayValue("Second case");
    expect(await screen.findByText("MRN SESSION-6")).toBeVisible();
    await user.type(screen.getByLabelText("Recommendation"), " Resect ");
    await user.selectOptions(screen.getByLabelText("Urgency"), "Urgent");
    await user.click(screen.getByRole("button", { name: "Propose" }));
    await waitFor(() => expect(screen.queryByLabelText("Recommendation")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Propose decision" })).toHaveFocus();
    expect(posts[0].body).toMatchObject({ session_id: 10, recommendation: "Resect", decision_type: "treatment_recommendation", urgency: "urgent" });
  });
});

describe("A session that does not load", () => {
  afterEach(() => resetStores());
  it("separates a missing session from a server failure", async () => {
    const user = userEvent.setup();
    route("get", "/api/sessions/10", (_, count) => (count === 1 ? fail(500) : fail(404, "Not found")));
    renderWithProviders(<Routes><Route path="/sessions/:id" element={<SessionDetailPage />} /></Routes>, { initialRoute: "/sessions/10" });
    await user.click(await screen.findByRole("button", { name: /retry|try again/i }));
    expect(await screen.findByRole("heading", { name: "Session not found" })).toBeInTheDocument();
  });
});
