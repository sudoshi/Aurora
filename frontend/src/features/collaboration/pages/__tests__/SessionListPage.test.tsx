import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { fail, localIso, ok, paged, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import SessionListPage from "../SessionListPage";

const session = (id: number, status: string, scheduled_at: string, extra: object = {}) => ({
  id, title: `Session ${id}`, description: null, scheduled_at, duration_minutes: 45, status, session_type: "tumor_board", created_by: 1, started_at: null, ended_at: null, notes: null,
  created_at: "2026-01-01T00:00:00Z", creator: { id: 1, name: "Ilse Marrow" }, session_cases_count: 1, participants_count: 2, ...extra,
});
const open = (at = "/sessions") => renderWithProviders(<Routes><Route path="/sessions" element={<SessionListPage />} /><Route path="/sessions/:id" element={<h1>Session page</h1>} /></Routes>, { initialRoute: at });

afterEach(() => resetStores());

describe("SessionListPage", () => {
  it("separates open sessions from ended ones, newest ended first", async () => {
    route("get", "/api/sessions", () => paged([
      session(1, "live", localIso(2026, 6, 3, 14, 30), { description: "Liver cases" }), session(2, "scheduled", localIso(2026, 6, 4, 8)),
      session(3, "completed", localIso(2026, 1, 5)), session(4, "cancelled", localIso(2026, 2, 5), { session_cases_count: 0, participants_count: 1, session_type: "mdc" }),
    ]));
    open();
    const upcoming = within(await screen.findByRole("region", { name: "Upcoming" })).getAllByRole("link");
    expect(upcoming.map((a) => a.getAttribute("href"))).toEqual(["/sessions/1", "/sessions/2"]);
    expect(upcoming[0]).toHaveTextContent("Wed, Jun 32:30 PMSession 1Liver casesTumor board, 45 min, 1 case, 2 participantsLive");
    expect(upcoming[1]).not.toHaveTextContent("Scheduled");
    const past = within(screen.getByRole("region", { name: "Past" })).getAllByRole("link");
    expect(past.map((a) => a.getAttribute("href"))).toEqual(["/sessions/4", "/sessions/3"]);
    expect(past[0]).toHaveTextContent("Multidisciplinary conference, 45 min, 0 cases, 1 participantCancelled");
  });

  it("filters by type on the server and returns to the first page", async () => {
    const asked = route("get", "/api/sessions", (s) => paged([session(1, "scheduled", localIso(2026, 6, 3))].filter(() => s.query.session_type !== "ad_hoc"), { page: Number(s.query.page), last_page: 3 }));
    open("/sessions?page=2");
    expect(await screen.findByText("Page 2 of 3")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page 3 of 3")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Next" })).toBeDisabled());
    await userEvent.click(screen.getByRole("button", { name: "Ad hoc" }));
    expect(await screen.findByRole("heading", { name: "No ad hoc session" })).toBeInTheDocument();
    expect(asked.at(-1)?.query).toEqual({ session_type: "ad_hoc", page: "1", per_page: "100" });
  });

  it("schedules a session at the local time chosen and opens it", async () => {
    route("get", "/api/sessions", () => paged([]));
    const sent = route("post", "/api/sessions", (_s, n) => (n === 1 ? fail(422, "Invalid", { scheduled_at: ["The scheduled at field must be a date after now."] }) : ok(session(12, "scheduled", localIso(2099, 6, 3)), 201)));
    open();
    expect(await screen.findByRole("heading", { name: "No sessions yet" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Schedule session" }));
    const dialog = within(screen.getByRole("dialog"));
    const save = dialog.getByRole("button", { name: "Schedule session" });
    await userEvent.type(dialog.getByLabelText("Title"), "  Liver board ");
    expect(save).toBeDisabled();
    fireEvent.change(dialog.getByLabelText("Date and time"), { target: { value: "2099-06-03T14:30" } });
    await userEvent.selectOptions(dialog.getByLabelText("Type"), "surgical_planning");
    fireEvent.change(dialog.getByLabelText("Length in minutes"), { target: { value: "90" } });
    await userEvent.click(save);
    expect(await dialog.findByRole("alert")).toHaveTextContent("The scheduled at field must be a date after now.");
    await userEvent.type(dialog.getByLabelText("Purpose (optional)"), "Two cases");
    await userEvent.click(save);
    expect(await screen.findByRole("heading", { name: "Session page" })).toBeInTheDocument();
    const body = { title: "Liver board", session_type: "surgical_planning", scheduled_at: localIso(2099, 6, 3, 14, 30), duration_minutes: 90 };
    expect(sent.map((s) => s.body)).toEqual([body, { ...body, description: "Two cases" }]);
  });

  it("drops an old error when the form is closed and opened again", async () => {
    route("get", "/api/sessions", () => fail(500));
    route("post", "/api/sessions", () => fail(500));
    open("/sessions?new=1");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Board" } });
    fireEvent.change(screen.getByLabelText("Date and time"), { target: { value: "2099-06-03T14:30" } });
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Schedule session" }));
    expect(await screen.findByText("Unable to schedule the session. Please try again.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await screen.findByText("Unable to load sessions. Please try again.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Schedule session" }));
    expect(screen.queryByText("Unable to schedule the session. Please try again.")).not.toBeInTheDocument();
  });
});
