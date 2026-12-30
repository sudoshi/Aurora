import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, ok, route } from "@/test/api";
import { createMockUser } from "@/test/factories";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import type { Decision } from "../../types/decision";
import { DecisionCard } from "../DecisionCard";

const vote = (id: number, user_id: number, value: "agree" | "disagree" | "abstain", comment: string | null = null, name?: string) =>
  ({ id, decision_id: 3, user_id, vote: value, comment, created_at: "2026-03-02T00:00:00Z", ...(name && { user: { id: user_id, name } }) });
const decision: Decision = {
  id: 3, case_id: 20, session_id: null, proposed_by: 2, decision_type: "treatment_recommendation", recommendation: "Resect segment IV", rationale: "Solitary lesion", guideline_reference: "NCCN 2026",
  status: "under_review", finalized_at: null, urgency: "urgent", created_at: "2026-03-02T00:00:00.000000Z", proposer: { id: 2, name: "Ilse Marrow" }, clinical_case: { id: 20, title: "Liver lesion" },
  votes: [vote(1, 1, "agree"), vote(2, 4, "disagree")],
  follow_ups: [{ id: 9, decision_id: 3, assigned_to: 8, title: "Book theatre", description: "Early slot", due_date: "2099-04-01T00:00:00.000000Z", status: "in_progress", completed_at: null, assignee: { id: 8, name: "Otto Brill" } }],
};

beforeEach(() => {
  useAuthStore.setState({ user: createMockUser({ id: 1 }) });
  route("get", "/api/decisions/3/votes", () => ok([vote(1, 1, "agree", null, "Wren Ashdown"), vote(2, 4, "disagree", "Margins are unclear")]));
  route("get", "/api/cases/20", () => ok({ id: 20, title: "Liver lesion", patient_id: null, team_members: [{ id: 1, user_id: 5, role: "reviewer", user: { id: 5, name: "Alma Quill" } }] }));
});
afterEach(() => resetStores());

describe("DecisionCard", () => {
  it("counts votes, marks the reader's own, and shows who voted when opened", async () => {
    renderWithProviders(<DecisionCard decision={decision} showCase />);
    expect(screen.getByRole("button", { name: "Agree 1" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Disagree 1" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("2 votes")).toBeInTheDocument();
    expect(screen.getByText(/Proposed Mar 2, 2026 by Ilse Marrow/)).toHaveTextContent("Guideline: NCCN 2026");
    expect(screen.getByRole("link", { name: "Liver lesion" })).toHaveAttribute("href", "/cases/20?tab=decisions");
    await userEvent.click(screen.getByRole("button", { name: "Votes and follow-up (1)" }));
    const votes = within(screen.getByRole("region", { name: "Votes" }));
    expect(await votes.findByText("Wren Ashdown, agree")).toBeInTheDocument();
    expect(votes.getByText("Former member, disagree")).toBeInTheDocument();
    expect(votes.getByText("Margins are unclear")).toBeInTheDocument();
  });

  it("shows an observer the decision and its votes without any way to act", async () => {
    renderWithProviders(<DecisionCard decision={decision} alwaysOpen observing />);
    expect(await screen.findByText("Wren Ashdown, agree")).toBeInTheDocument();
    expect(screen.getByText("1 agreed, 1 disagreed, 0 abstained")).toBeInTheDocument();
    for (const name of ["Agree 1", "Approve", "Edit decision"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/comment with your vote/i)).not.toBeInTheDocument();
  });

  it("changes the outcome and never offers the one it already has", async () => {
    const sent = route("post", "/api/decisions/3/finalize", (_s, n) => (n === 1 ? fail(403, "Only a moderator can finalize.") : ok({ ...decision, status: "approved" })));
    renderWithProviders(<DecisionCard decision={{ ...decision, status: "deferred" }} />);
    expect(screen.queryByRole("button", { name: "Defer" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reject" }));
    const review = within(await screen.findByRole("dialog", { name: "Reject decision?" }));
    expect(await review.findByText("Liver lesion")).toBeVisible();
    expect(review.getByText("Resect segment IV")).toBeVisible();
    expect(sent).toHaveLength(0);
    await userEvent.click(review.getByRole("button", { name: "Cancel" }));
    expect(sent).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Reject" }));
    const reject = screen.getByRole("button", { name: "Confirm rejection" });
    await waitFor(() => expect(reject).toBeEnabled());
    await userEvent.click(reject);
    expect(await screen.findByRole("alert")).toHaveTextContent("Only a moderator can finalize.");
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    const approve = screen.getByRole("button", { name: "Confirm approval" });
    await waitFor(() => expect(approve).toBeEnabled());
    await userEvent.click(approve);
    expect(await screen.findByRole("status")).toHaveTextContent("Decision marked approved");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(sent.map((s) => s.body)).toEqual([{ status: "rejected" }, { status: "approved" }]);
  });

  it.each([
    ["recommendation", { recommendation: "Review again" }],
    ["guideline reference", { guideline_reference: "Updated evidence" }],
    ["board plan", { board_review: { candidacy: "candidate" as const, procedural_plan: "Revised plan" } }],
  ] as const)("requires a fresh review if the %s changed while approval was open", async (_, change) => {
    const sent = route("post", "/api/decisions/3/finalize", () => ok({ ...decision, status: "approved" }));
    const before: Decision = { ...decision, board_review: { candidacy: "candidate", procedural_plan: "Initial plan" } };
    const { rerender } = renderWithProviders(<DecisionCard decision={before} />);
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    const confirm = screen.getByRole("button", { name: "Confirm approval" });
    await waitFor(() => expect(confirm).toBeEnabled());
    rerender(<DecisionCard decision={{ ...before, votes_count: 3 }} />);
    expect(confirm).toBeEnabled();
    rerender(<DecisionCard decision={{ ...before, ...change }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("The decision changed");
    expect(confirm).toBeDisabled();
    await userEvent.click(confirm);
    expect(sent).toHaveLength(0);
  });

  it("clears the comment once the vote is recorded", async () => {
    const sent = route("post", "/api/decisions/3/vote", () => ok(vote(3, 1, "abstain"), 201));
    renderWithProviders(<DecisionCard decision={decision} alwaysOpen />);
    const comment = screen.getByLabelText(/comment with your vote/i);
    await userEvent.type(comment, " Recused ");
    await userEvent.click(screen.getByRole("button", { name: "Abstain 0" }));
    expect(await screen.findByText("Vote recorded")).toBeInTheDocument();
    expect(comment).toHaveValue("");
    await userEvent.click(screen.getByRole("button", { name: "Agree 1" }));
    await waitFor(() => expect(sent.map((s) => s.body)).toEqual([{ vote: "abstain", comment: "Recused" }, { vote: "agree" }]));
  });

  it("saves an edit, sending emptied fields as null", async () => {
    const sent = route("patch", "/api/decisions/3", () => ok(decision));
    renderWithProviders(<DecisionCard decision={decision} alwaysOpen />);
    await userEvent.click(screen.getByRole("button", { name: "Edit decision" }));
    const save = screen.getByRole("button", { name: "Save decision" });
    await userEvent.clear(screen.getByLabelText("Recommendation text"));
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Recommendation text"), "Ablate");
    await userEvent.clear(screen.getByLabelText("Rationale"));
    await userEvent.clear(screen.getByLabelText("Guideline reference"));
    await userEvent.selectOptions(screen.getByLabelText("Urgency"), "emergent");
    await userEvent.selectOptions(screen.getByLabelText("Type"), "referral");
    await userEvent.click(save);
    expect(await screen.findByText("Decision updated")).toBeInTheDocument();
    expect(sent[0].body).toEqual({ recommendation: "Ablate", rationale: null, guideline_reference: null, decision_type: "referral", urgency: "emergent" });
    expect(screen.queryByLabelText("Recommendation text")).not.toBeInTheDocument();
  });

  it("keeps an assignee who left the team when a follow-up is edited", async () => {
    const sent = route("patch", "/api/follow-ups/9", () => ok({}));
    renderWithProviders(<DecisionCard decision={decision} alwaysOpen />);
    await userEvent.click(screen.getByRole("button", { name: 'Edit "Book theatre"' }));
    const assignee = screen.getByLabelText("Assigned to");
    await within(assignee).findByRole("option", { name: "Alma Quill" });
    expect(assignee).toHaveDisplayValue("Otto Brill");
    expect(screen.getByLabelText("Due")).toHaveValue("2099-04-01");
    await userEvent.selectOptions(screen.getByLabelText("Status"), "completed");
    fireEvent.change(screen.getByLabelText("Due"), { target: { value: "" } });
    await userEvent.click(screen.getByRole("button", { name: "Save follow-up" }));
    expect(await screen.findByText("Follow-up updated")).toBeInTheDocument();
    expect(sent[0].body).toEqual({ title: "Book theatre", description: "Early slot", assigned_to: 8, due_date: null, status: "completed" });
  });

  it("adds a follow-up and completes one", async () => {
    const created = route("post", "/api/decisions/3/follow-ups", () => ok({ id: 10 }, 201));
    const updated = route("patch", "/api/follow-ups/9", () => fail(500));
    renderWithProviders(<DecisionCard decision={decision} alwaysOpen />);
    expect(screen.queryByLabelText("Due")).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Follow-up task title"), "Call pathology");
    await within(screen.getByLabelText("Assigned to")).findByRole("option", { name: "Alma Quill" });
    await userEvent.selectOptions(screen.getByLabelText("Assigned to"), "Alma Quill");
    fireEvent.change(screen.getByLabelText("Due"), { target: { value: "2099-05-01" } });
    await userEvent.click(screen.getByRole("button", { name: "Add follow-up" }));
    expect(await screen.findByText("Follow-up task added")).toBeInTheDocument();
    expect(created[0].body).toEqual({ title: "Call pathology", assigned_to: 5, due_date: "2099-05-01" });
    await userEvent.click(screen.getByRole("checkbox", { name: 'Mark "Book theatre" completed' }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to update the follow-up. Please try again.");
    expect(updated[0].body).toEqual({ status: "completed" });
  });

  it("shows the board review with a final decision", () => {
    renderWithProviders(<DecisionCard decision={{ ...decision, status: "approved", finalized_at: "2026-03-09T00:00:00Z", board_review: { candidacy: "not_candidate", procedural_plan: "TAVI", follow_up_plan: null } }} />);
    const review = screen.getByTestId("decision-board-review-3");
    expect(review.textContent).toBe("Candidacy: Not candidateProcedural plan: TAVI");
    expect(screen.getByText(/approved Mar 9, 2026/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });
});
