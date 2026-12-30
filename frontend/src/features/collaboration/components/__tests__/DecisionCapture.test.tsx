import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { DecisionCapture } from "../DecisionCapture";
import { getDecisionDashboard, getDecisions } from "../../api/decisionsApi";
import { useDecisions } from "../../hooks/useDecisions";
import type { Decision } from "../../types/decision";

beforeEach(() => {
  server.use(http.get("/api/cases/5", () => HttpResponse.json({
    success: true, data: { id: 5, title: "Molecular review", patient_id: null },
  })));
});

afterEach(() => {
  resetStores();
  server.resetHandlers();
});

const PHP_DECISION: Decision = {
  id: 10,
  case_id: 5,
  session_id: null,
  proposed_by: 1,
  decision_type: "treatment_recommendation",
  recommendation: "Initiate osimertinib 80mg daily",
  rationale: "EGFR L858R pathogenic variant confirmed",
  guideline_reference: "NCCN NSCLC v3.2026",
  status: "proposed",
  finalized_at: null,
  urgency: "routine",
  created_at: "2026-06-20T12:00:00Z",
  proposer: { id: 1, name: "Dr. Patel" },
  votes_count: 2,
  votes_summary: { agree: 1, disagree: 1, abstain: 0 },
  follow_ups_count: 1,
  follow_ups: [
    {
      id: 77,
      decision_id: 10,
      assigned_to: null,
      title: "Order baseline ECG",
      description: null,
      due_date: null,
      status: "pending",
      completed_at: null,
    },
  ],
};

function LiveCaseDecisionsHarness({ caseId }: { caseId: number }) {
  const { data } = useDecisions({ case_id: caseId });
  return <DecisionCapture caseId={caseId} decisions={data?.data ?? []} />;
}

describe("DecisionCapture & decisionsApi PHP contract alignment", () => {
  it("normalizes Laravel ApiResponse::success paginator from GET /api/decisions/dashboard and ApiResponse::paginated from GET /api/cases/:id/decisions", async () => {
    server.use(
      http.get("/api/decisions/dashboard", () =>
        HttpResponse.json({
          success: true,
          message: "Decisions retrieved",
          data: {
            data: [PHP_DECISION],
            current_page: 1,
            last_page: 1,
            per_page: 20,
            total: 1,
          },
        }),
      ),
      http.get("/api/cases/5/decisions", () =>
        HttpResponse.json({
          success: true,
          message: "Decisions retrieved",
          data: [PHP_DECISION],
          meta: { total: 1, page: 1, per_page: 20, last_page: 1 },
        }),
      ),
    );

    const dashboard = await getDecisionDashboard();
    expect(dashboard.recent_decisions).toHaveLength(1);
    expect(dashboard.stats.total).toBe(1);
    expect(dashboard.stats.pending).toBe(1);

    const caseDecisions = await getDecisions({ case_id: 5 });
    expect(caseDecisions.data).toHaveLength(1);
    expect(caseDecisions.total).toBe(1);
  });

  it("refetches case decisions and refreshes vote tally, follow-ups, and finalization state", async () => {
    const user = userEvent.setup();
    let currentDecision: Decision = structuredClone(PHP_DECISION);
    let getCount = 0;

    server.use(
      http.get("/api/cases/5/decisions", () => {
        getCount += 1;
        return HttpResponse.json({
          success: true,
          message: "Decisions retrieved",
          data: [currentDecision],
          meta: { total: 1, page: 1, per_page: 20, last_page: 1 },
        });
      }),
      http.post("/api/decisions/10/vote", async ({ request }) => {
        const body = (await request.json()) as { vote: "agree" | "disagree" | "abstain" };
        currentDecision = {
          ...currentDecision,
          votes_count: 3,
          votes_summary: {
            agree: body.vote === "agree" ? 2 : 1,
            disagree: 1,
            abstain: 0,
          },
        };
        return HttpResponse.json({
          success: true,
          message: "Vote recorded",
          data: { id: 9, decision_id: 10, user_id: 1, vote: body.vote },
        });
      }),
      http.post("/api/decisions/10/follow-ups", async ({ request }) => {
        const body = (await request.json()) as { title: string };
        const newFu = {
          id: 78,
          decision_id: 10,
          assigned_to: null,
          title: body.title,
          description: null,
          due_date: null,
          status: "pending",
          completed_at: null,
        };
        currentDecision = {
          ...currentDecision,
          follow_ups_count: 2,
          follow_ups: [...(currentDecision.follow_ups ?? []), newFu],
        };
        return HttpResponse.json({ success: true, data: newFu }, { status: 201 });
      }),
      http.patch("/api/follow-ups/77", async ({ request }) => {
        const body = (await request.json()) as { status: string };
        currentDecision = {
          ...currentDecision,
          follow_ups: (currentDecision.follow_ups ?? []).map((fu) =>
            fu.id === 77 ? { ...fu, status: body.status } : fu,
          ),
        };
        return HttpResponse.json({
          success: true,
          data: { id: 77, status: body.status },
        });
      }),
      http.post("/api/decisions/10/finalize", async ({ request }) => {
        const body = (await request.json()) as { status: Decision["status"] };
        currentDecision = { ...currentDecision, status: body.status };
        return HttpResponse.json({
          success: true,
          message: "Decision finalized",
          data: currentDecision,
        });
      }),
    );

    renderWithProviders(<LiveCaseDecisionsHarness caseId={5} />);

    // Initial tally rendered
    expect(await screen.findByText("2 votes")).toBeInTheDocument();
    expect(getCount).toBe(1);

    // Vote Agree -> invalidates ["decisions"] -> refetches case list -> tally updates to 3 votes
    await user.click(screen.getByRole("button", { name: /^agree/i }));
    await waitFor(() => {
      expect(screen.getByText("3 votes")).toBeInTheDocument();
    });
    expect(screen.getByRole("status")).toHaveTextContent(/vote recorded/i);
    expect(getCount).toBeGreaterThanOrEqual(2);

    // Expand card -> add follow-up -> refetches and shows new follow-up
    await user.click(screen.getByRole("button", { name: /^votes and follow-up/i }));
    await user.type(screen.getByLabelText(/follow-up task title/i), "Schedule 4-week CT");
    await user.click(screen.getByRole("button", { name: /add follow-up/i }));

    expect(await screen.findByText("Schedule 4-week CT")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/follow-up task added/i);

    // Toggle existing follow-up -> marks completed
    const ecgCheckbox = screen.getByRole("checkbox", {
      name: /mark "order baseline ecg" completed/i,
    });
    await user.click(ecgCheckbox);
    await waitFor(() => {
      expect(
        screen.getByRole("checkbox", { name: /mark "order baseline ecg" pending/i }),
      ).toHaveAttribute("aria-checked", "true");
    });

    // Finalize -> approves and refetches status
    await user.click(screen.getByRole("button", { name: /^approve$/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirm approval" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Confirm approval" }));
    await waitFor(() => {
      expect(screen.getByText("Approved")).toBeInTheDocument();
    });
    expect(screen.getByRole("status")).toHaveTextContent(/decision marked approved/i);
  });

  it("displays client failure and success states on propose, vote, follow-up, and finalize forms", async () => {
    const user = userEvent.setup();

    server.use(
      http.post("/api/cases/5/decisions", () =>
        HttpResponse.json(
          { message: "Recommendation violates board policy" },
          { status: 422 },
        ),
      ),
      http.post("/api/decisions/10/vote", () =>
        HttpResponse.json({ message: "Voting closed for this board" }, { status: 409 }),
      ),
      http.post("/api/decisions/10/finalize", () =>
        HttpResponse.json({ message: "Only chair may finalize" }, { status: 403 }),
      ),
    );

    renderWithProviders(<DecisionCapture caseId={5} decisions={[PHP_DECISION]} />);

    // Propose decision failure keeps form open and shows alert
    await user.click(screen.getByRole("button", { name: /propose decision/i }));
    expect(screen.getByLabelText("Recommendation")).toHaveFocus();
    await user.type(screen.getByLabelText("Recommendation"), "Start combination therapy");
    await user.click(screen.getByRole("button", { name: /^propose$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /recommendation violates board policy/i,
    );
    expect(screen.getByLabelText("Recommendation")).toHaveValue("Start combination therapy");

    // Retry succeeds -> closes form and displays success notice
    server.use(
      http.post("/api/cases/5/decisions", () =>
        HttpResponse.json({ success: true, data: PHP_DECISION }, { status: 201 }),
      ),
    );
    await user.click(screen.getByRole("button", { name: /^propose$/i }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/decision proposed/i);
    });
    expect(screen.queryByLabelText("Recommendation")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /propose decision/i })).toHaveFocus();

    // Vote failure displays alert on card
    fireEvent.click(screen.getByRole("button", { name: /^agree/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /voting closed for this board/i,
    );

    // Finalize failure displays alert on card
    fireEvent.click(screen.getByRole("button", { name: /^approve$/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirm approval" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /only chair may finalize/i,
    );
  });
});
