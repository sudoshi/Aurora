import { afterEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import { fail, localIso, ok, rosterPatient, route } from "@/test/api";
import { createMockUser } from "@/test/factories";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { DashboardPage } from "../DashboardPage";

const counts = { patients: 1200, open_cases: 4, upcoming_sessions: 2, open_decisions: 3, needs_my_vote: 1, open_follow_ups: 1, open_tasks: 2, new_alerts: 0, open_odysseys: 5, variants: 9, imaging_studies: 8, open_flags: 6 };
const overview = {
  counts,
  sessions: [
    { id: 5, title: "Liver board", scheduled_at: localIso(2026, 6, 3, 14, 30), duration_minutes: 60, status: "live", session_type: "tumor_board", session_cases_count: 1, participants_count: 3 },
    { id: 6, title: "Valve review", scheduled_at: localIso(2026, 6, 4, 8), duration_minutes: 30, status: "scheduled", session_type: "mdc", session_cases_count: 2, participants_count: 3 },
  ],
  votes_needed: [{ id: 7, case_id: 20, recommendation: "Resect segment IV", decision_type: "treatment_recommendation", urgency: "urgent", status: "proposed", clinical_case: { id: 20, title: "Liver lesion" }, created_at: "" }],
  tasks: [
    { id: 1, title: "Undated task", due_date: null, priority: "normal", status: "pending", patient_id: 7, assigned_to: null, first_name: "Wren", last_name: "Ashdown" },
    { id: 2, title: "Later task", due_date: "2099-01-01", priority: "high", status: "pending", patient_id: 8, assigned_to: null, first_name: "Otto", last_name: "Brill" },
  ],
  follow_ups: [{ id: 1, title: "Overdue follow-up", due_date: "2020-01-01", status: "pending", assigned_to: null, case_id: 20 }],
};
const kase = (id: number, status: string, urgency: string, clinical_question: string | null = null) => ({ id, title: `Case ${id}`, status, urgency, clinical_question });

function Where() { const { pathname, search } = useLocation(); return <output data-testid="where">{pathname + search}</output>; }
const open = () => renderWithProviders(<><Routes><Route path="/" element={<DashboardPage />} /><Route path="*" element={null} /></Routes><Where /></>);
const section = async (name: string) => within(await screen.findByRole("region", { name }));

afterEach(() => resetStores());

describe("DashboardPage", () => {
  it("orders open questions by urgency and leaves closed cases out", async () => {
    useAuthStore.setState({ user: createMockUser({ name: "Ilse Marrow" }) });
    route("get", "/api/workspace/overview", () => ok(overview));
    route("get", "/api/workspace/patients", () => ok([
      rosterPatient({ id: 1, case: kase(1, "active", "routine", "Is surgery safe?") }), rosterPatient({ id: 2, case: kase(2, "closed", "emergent") }),
      rosterPatient({ id: 3, case: kase(3, "active", "emergent"), primary_condition: "Sepsis" }), rosterPatient({ id: 4, case: kase(4, "in_review", "urgent") }), rosterPatient({ id: 5 }),
    ]));
    open();
    const questions = await section("Open clinical questions");
    expect(questions.getAllByRole("listitem").map((li) => li.querySelector(".row-title")?.textContent)).toEqual(["Case 3", "Case 4", "Is surgery safe?"]);
    expect(questions.getAllByRole("listitem")[0]).toHaveTextContent("Wren Ashdown, SepsisEmergent");
    expect(questions.getAllByRole("listitem")[2]).toHaveTextContent(/no diagnosis recorded$/);
    expect(screen.getByText(/signed in as Ilse Marrow/)).toBeInTheDocument();
    const filter = questions.getByRole("button", { name: /urgent or emergent/i });
    await userEvent.click(filter);
    expect(filter).toHaveAttribute("aria-pressed", "true");
    expect(questions.getAllByRole("listitem")).toHaveLength(2);
    expect(questions.queryByText("Is surgery safe?")).toBeNull();
    await userEvent.click(filter);
    expect(questions.getByText("Is surgery safe?")).toBeVisible();
  });

  it("links each total, session, vote and task to its place, soonest first", async () => {
    route("get", "/api/workspace/overview", () => ok(overview));
    route("get", "/api/workspace/patients", () => ok([]));
    open();
    const totals = within(await screen.findByRole("navigation", { name: "Workspace totals" }));
    expect(totals.getByRole("link", { name: /^1,200 ?Patients$/  })).toHaveAttribute("href", "/profiles");
    expect(totals.getByRole("link", { name: /^1 ?Decisions awaiting you$/ })).toHaveAttribute("href", "/decisions?view=mine");
    expect(totals.getByRole("link", { name: /^6 ?Open flags$/ })).toHaveAttribute("href", "/profiles?show=flagged");

    const sessions = (await section("Sessions")).getAllByRole("listitem");
    expect(sessions[0]).toHaveTextContent("Liver boardJun 3, 2026, 2:30 PM, 60 min, 1 caseLive");
    expect(sessions[1]).toHaveTextContent(/30 min, 2 cases$/);

    const vote = (await section("Awaiting your vote")).getByRole("link", { name: /Resect segment IV/ });
    expect(vote).toHaveAttribute("href", "/decisions?open=7");
    expect(vote).toHaveTextContent("Liver lesion, Treatment recommendationUrgent");

    const due = (await section("Tasks and follow-up")).getAllByRole("link");
    expect(due.map((d) => [d.querySelector(".row-title")?.textContent, d.getAttribute("href")])).toEqual([
      ["Overdue follow-up", "/cases/20?tab=decisions"], ["Later task", "/profiles/8"], ["Undated task", "/profiles/7"],
    ]);
    expect(due[0]).toHaveTextContent(/days overdue$/);
    expect(due[1]).toHaveTextContent("Otto Brill · Aurora ID 8High");
    expect(due[2]).toHaveTextContent(/Wren Ashdown · Aurora ID 7No due date$/);
  });

  it("adds up the activity of all patients and opens the roster by record type", async () => {
    route("get", "/api/workspace/overview", () => ok({
      ...overview, counts: { ...counts, upcoming_sessions: 0, needs_my_vote: 0, open_follow_ups: 0, open_tasks: 0 },
      sessions: [], votes_needed: [], tasks: [], follow_ups: [],
    }));
    route("get", "/api/workspace/patients", () => ok([rosterPatient({ id: 1, activity: { visit: { "2026-01": 2 } } }), rosterPatient({ id: 2, activity: { visit: { "2026-01": 3 }, note: { "2026-02": 1 } } })]));
    open();
    const chart = await section("Records for all 2 patients");
    expect(chart.getByRole("img")).toHaveAccessibleName(/5 visits, 1 notes$/);
    for (const text of ["No open recommendation needs your vote.", /^Nothing is due/, /^No session is scheduled/, /^No open case is linked/]) expect(await screen.findByText(text)).toBeInTheDocument();
    await userEvent.click(chart.getByRole("button", { name: /Visits/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/profiles?has=visit");
  });

  it("does not signal an empty queue if a nonzero total arrives without its rows", async () => {
    route("get", "/api/workspace/overview", () => ok({ ...overview, sessions: [], votes_needed: [], tasks: [], follow_ups: [] }));
    route("get", "/api/workspace/patients", () => ok([]));
    open();
    expect(await screen.findAllByText(/could not be listed/)).toHaveLength(3);
    expect(screen.queryByText(/nothing is due|no open recommendation|no session is scheduled/i)).toBeNull();
  });

  it("identifies limited queues and lets a reader reach questions after the tenth", async () => {
    route("get", "/api/workspace/overview", () => ok({ ...overview, counts: { ...counts, needs_my_vote: 7 } }));
    route("get", "/api/workspace/patients", () => ok(Array.from({ length: 12 }, (_, i) =>
      rosterPatient({ id: i + 1, case: kase(i + 1, "active", "urgent") }))));
    open();
    const questions = await section("Open clinical questions");
    expect(await screen.findByText("Newest 1 of 7")).toBeInTheDocument();
    expect(questions.getByText("Showing 10 of 12 roster questions")).toBeVisible();
    await userEvent.click(questions.getByRole("button", { name: "Show more" }));
    expect(questions.getAllByRole("listitem")).toHaveLength(12);
    expect(questions.getByRole("link", { name: /Case 12/ })).toHaveAttribute("href", "/cases/12");
  });

  it("still shows patients when today's work cannot be loaded", async () => {
    route("get", "/api/workspace/overview", () => fail(500));
    route("get", "/api/workspace/patients", () => ok([rosterPatient({ id: 1, case: kase(1, "active", "routine") })]));
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load today's work");
    expect(await screen.findByRole("link", { name: /Case 1/ })).toBeInTheDocument();
    expect(screen.queryByText(/^Nothing is due/)).not.toBeInTheDocument();
  });
});
