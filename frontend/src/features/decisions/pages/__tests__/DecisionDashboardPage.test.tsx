import { afterEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import DecisionDashboardPage from "../DecisionDashboardPage";

afterEach(() => { resetStores(); server.resetHandlers(); });

const decision = {
  id: 7, case_id: 20, session_id: null, proposed_by: 5, decision_type: "monitoring_plan", recommendation: "Repeat the MRI in 12 weeks",
  rationale: null, guideline_reference: null, status: "proposed", finalized_at: null, urgency: "routine", created_at: "2026-12-01T00:00:00Z",
  clinical_case: { id: 20, title: "Residual meningioma" }, votes_summary: { agree: 1, disagree: 0, abstain: 0 }, votes_count: 1, follow_ups: [],
};

function serve(status: string) {
  const { votes_summary: _s, votes_count: _c, ...detail } = decision;
  server.use(
    http.get("/api/cases/20", () => HttpResponse.json({ success: true, data: {
      ...decision.clinical_case, patient_id: 17,
      patient: { id: 17, first_name: "Example", last_name: "Person", mrn: "TEST-17" },
    } })),
    http.get("/api/workspace/overview", () => HttpResponse.json({ data: { counts: { needs_my_vote: 0, open_follow_ups: 0 }, votes_needed: [], sessions: [], tasks: [], follow_ups: [] } })),
    http.get("/api/decisions/dashboard", () => HttpResponse.json({ success: true, data: { data: [{ ...decision, status }], current_page: 1, last_page: 1, per_page: 20, total: 1 } })),
    http.get("/api/decisions/7", () => HttpResponse.json({ success: true, data: { ...detail, status, votes: [{ id: 1, decision_id: 7, user_id: 8, vote: "agree", comment: null, created_at: "" }] } })),
    http.get("/api/decisions/7/votes", () => HttpResponse.json({ success: true, data: [{ id: 1, decision_id: 7, user_id: 8, vote: "agree", comment: "Matched sequences, please", created_at: "", user: { id: 8, name: "Miko Alvren" } }] })),
  );
}

describe("DecisionDashboardPage", () => {
  it("does not offer actions if the case and observer role could not be verified", async () => {
    serve("proposed");
    server.use(http.get("/api/cases/20", () => HttpResponse.json({}, { status: 403 })));
    renderWithProviders(<DecisionDashboardPage />, { initialRoute: "/decisions?open=7" });
    const dialog = within(await screen.findByRole("dialog", { name: "Decision" }));
    expect(await dialog.findByText(/unable to verify the linked case/i)).toBeVisible();
    expect(dialog.queryByRole("button", { name: /^agree/i })).toBeNull();
  });

  it("blocks voting when a decision refers to a previous patient on the case", async () => {
    serve("proposed");
    server.use(http.get("/api/decisions/7", () => HttpResponse.json({
      success: true, data: { ...decision, patient_id: 22 },
    })));
    renderWithProviders(<DecisionDashboardPage />, { initialRoute: "/decisions?open=7" });
    const dialog = within(await screen.findByRole("dialog", { name: "Decision" }));
    expect(await dialog.findByText(/unable to verify the linked case/i)).toBeVisible();
    expect(dialog.queryByText("Example Person")).toBeNull();
    expect(dialog.queryByRole("button", { name: /^agree/i })).toBeNull();
    expect(dialog.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("opens the decision named in the URL, sends a comment with the vote, and shows the server's 409", async () => {
    const user = userEvent.setup();
    let body: unknown;
    serve("proposed");
    server.use(http.post("/api/decisions/7/vote", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ message: "This decision is final. Propose a new decision to change it." }, { status: 409 });
    }));
    renderWithProviders(<DecisionDashboardPage />, { initialRoute: "/decisions?open=7" });

    const dialog = await screen.findByRole("dialog", { name: "Decision" });
    expect(await within(dialog).findByText("Matched sequences, please")).toBeInTheDocument();
    expect(within(dialog).getByText("Example Person")).toBeVisible();
    expect(within(dialog).getByText("MRN TEST-17")).toBeVisible();
    await user.type(within(dialog).getByLabelText(/comment with your vote/i), "Agree with the interval");
    await user.click(within(dialog).getByRole("button", { name: /^agree 1/i }));
    await waitFor(() => expect(body).toEqual({ vote: "agree", comment: "Agree with the interval" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/this decision is final/i);
  });

  it("offers no vote, edit or outcome control on a final decision", async () => {
    serve("approved");
    renderWithProviders(<DecisionDashboardPage />, { initialRoute: "/decisions?open=7" });
    const dialog = await screen.findByRole("dialog", { name: "Decision" });
    expect(await within(dialog).findByText("1 agreed, 0 disagreed, 0 abstained")).toBeInTheDocument();
    for (const name of [/^agree/i, /edit decision/i, /^defer/i, /^reject/i]) expect(within(dialog).queryByRole("button", { name })).not.toBeInTheDocument();
  });
});
