import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, ok, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { CollaborationPanel } from "../CollaborationPanel";
import type { PanelTab } from "../record/RecordPanelContext";

const at = "2026-03-02T00:00:00.000000Z";
const flag = (id: number, severity: string, title: string) => ({
  id, patient_id: 7, flagged_by: 2, flagger: { id: 2, name: "Ilse Marrow" }, domain: "condition", record_ref: `condition:${id}`, severity, title,
  description: null, resolved_at: null, resolved_by: null, created_at: at, updated_at: at,
});
const task = (id: number, title: string, due_date: string | null, priority = "normal") => ({
  id, patient_id: 7, created_by: 2, assigned_to: null, assignee: null, domain: null, record_ref: null, title, description: null, due_date, priority,
  status: "pending", completed_at: null, completed_by: null, created_at: at, updated_at: at,
});
const data = {
  discussions: [{ id: 1, case_id: 20, user_id: 2, user: { id: 2, name: "Ilse Marrow" }, parent_id: null, content: "Repeat the echo", domain: "condition", record_ref: "condition:4", patient_id: 7, created_at: at }],
  tasks: [task(1, "No date set", null), task(2, "Call the family", "2099-03-01T00:00:00.000000Z", "urgent")],
  follow_ups: [{ id: 9, decision_id: 3, assigned_to: 2, assignee: { id: 2, name: "Ilse Marrow" }, title: "Book the CT", description: null, due_date: "2020-01-01T00:00:00.000000Z", status: "pending", completed_at: null, patient_id: 7, created_at: at, updated_at: at }],
  flags: [flag(5, "informational", "Old address"), flag(6, "critical", "Penicillin allergy")],
  decisions: [{ id: 3, case_id: 20, session_id: null, proposed_by: 2, patient_id: 7, decision_type: "monitoring_plan", recommendation: "Scan in 12 weeks", rationale: null, status: "proposed", urgency: "routine",
    votes: [{ id: 1, decision_id: 3, user_id: 2, vote: "agree" }, { id: 2, decision_id: 3, user_id: 4, vote: "agree" }, { id: 3, decision_id: 3, user_id: 5, vote: "abstain" }], record_refs: null, finalized_at: null, created_at: at, updated_at: at }],
};

function Panel({ caseId = 20, tab: first = "discuss", refs: start = [], onOpen = vi.fn() }: { caseId?: number | null; tab?: PanelTab; refs?: string[]; onOpen?: () => void }) {
  const [tab, setTab] = useState<PanelTab>(first);
  const [refs, setRefs] = useState(start);
  return <CollaborationPanel patientId={7} caseId={caseId} tab={tab} onTab={setTab} refs={refs} onClearRefs={() => setRefs([])} refLabel={(r) => `Record ${r.split(":")[1]}`} onOpen={onOpen} onClose={vi.fn()} />;
}

const serve = () => route("get", "/api/patients/7/collaboration", () => ok(data));
afterEach(() => resetStores());

describe("CollaborationPanel", () => {
  it("counts open work and opens the record a comment is about", async () => {
    serve();
    const onOpen = vi.fn();
    renderWithProviders(<Panel onOpen={onOpen} />);
    await userEvent.click(await screen.findByRole("button", { name: "Record 4" }));
    expect(onOpen).toHaveBeenCalledWith("list", "condition");
    expect(screen.getByRole("button", { name: /^Tasks/ })).toHaveTextContent("Tasks3");
    expect(screen.getByRole("button", { name: /^Flags/ })).toHaveTextContent("Flags2");
  });

  it("anchors a comment to one record and names several in the text", async () => {
    const loads = serve();
    const sent = route("post", "/api/cases/20/discussions", () => ok({ id: 2 }, 201));
    const first = renderWithProviders(<Panel refs={["measurement:12"]} />);
    await screen.findByText("Repeat the echo");
    expect(screen.getByRole("button", { name: "Post" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Comment"), "  Haemolysed? ");
    await userEvent.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() => expect(screen.getByLabelText("Comment")).toHaveValue(""));
    expect(sent[0].body).toEqual({ content: "Haemolysed?", record_ref: "measurement:12", domain: "measurement" });
    expect(screen.queryByText(/^About/)).not.toBeInTheDocument();
    await waitFor(() => expect(loads).toHaveLength(2));
    first.unmount();

    renderWithProviders(<Panel refs={["measurement:12", "measurement:13"]} />);
    await userEvent.type(screen.getByLabelText("Comment"), "Both late");
    await userEvent.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1].body).toEqual({ content: "About Record 12, Record 13:\nBoth late" });
  });

  it("keeps the draft when posting fails", async () => {
    serve();
    route("post", "/api/cases/20/discussions", () => fail(500));
    renderWithProviders(<Panel />);
    await userEvent.type(screen.getByLabelText("Comment"), "Keep me");
    await userEvent.click(screen.getByRole("button", { name: "Post" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The comment was not posted. Try again.");
    expect(screen.getByLabelText("Comment")).toHaveValue("Keep me");
  });

  it("asks for a case before a discussion", async () => {
    serve();
    renderWithProviders(<Panel caseId={null} />);
    expect(screen.getByRole("link", { name: "Open a case" })).toHaveAttribute("href", "/cases?new=1&patient=7");
    expect(screen.queryByLabelText("Comment")).not.toBeInTheDocument();
  });

  it("orders work by due date and completes a task or a follow-up through its own route", async () => {
    serve();
    const tasks = route("patch", "/api/tasks/2", () => ok({ id: 2 }));
    const followUps = route("patch", "/api/follow-ups/9", () => fail(403, "Only the case team can change this."));
    renderWithProviders(<Panel tab="tasks" />);
    const rows = await screen.findAllByRole("listitem");
    expect(rows.map((r) => r.querySelector(".row-title")?.textContent)).toEqual(["Book the CT", "Call the family", "No date set"]);
    expect(rows[0]).toHaveTextContent(/days overdue/);
    expect(rows[1]).toHaveTextContent("Urgent");
    expect(rows[2]).toHaveTextContent("Unassigned");
    await userEvent.click(screen.getByRole("button", { name: "Complete Call the family" }));
    await waitFor(() => expect(tasks.map((t) => t.body)).toEqual([{ status: "completed" }]));
    await waitFor(() => expect(screen.getByRole("button", { name: "Complete Book the CT" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Complete Book the CT" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only the case team can change this.");
    expect(followUps[0].body).toEqual({ status: "completed" });
  });

  it("adds a task from the panel", async () => {
    serve();
    const sent = route("post", "/api/patients/7/tasks", () => fail(422, "Invalid", { title: ["The title is too long."] }));
    renderWithProviders(<Panel tab="tasks" />);
    await userEvent.click(await screen.findByRole("button", { name: "Create task" }));
    const dialog = within(screen.getByRole("dialog", { name: "Create task" }));
    expect(dialog.getByText("Patient ID 7")).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Team activity" })).not.toBeInTheDocument();
    await userEvent.type(dialog.getByLabelText("Task"), "Ring ward");
    await userEvent.click(dialog.getByRole("button", { name: "Save task" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("The title is too long.");
    expect(sent[0].body).toEqual({ title: "Ring ward", priority: "normal" });
  });

  it("lists critical flags first and resolves the one chosen", async () => {
    serve();
    const sent = route("patch", "/api/flags/6", () => ok({ id: 6 }));
    renderWithProviders(<Panel tab="flags" />);
    const rows = await screen.findAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Penicillin allergy");
    expect(rows[0]).toHaveTextContent("Ilse Marrow, Mar 2, 2026");
    await userEvent.click(screen.getByRole("button", { name: "Resolve Penicillin allergy" }));
    await waitFor(() => expect(sent.map((s) => s.body)).toEqual([{ resolve: true }]));
  });

  it("sums the votes of a decision and links to its case", async () => {
    serve();
    renderWithProviders(<Panel tab="decisions" />);
    const link = await screen.findByRole("link", { name: /Scan in 12 weeks/ });
    expect(link).toHaveTextContent("Monitoring plan, 2 agree, 1 abstain, Mar 2, 2026");
    expect(link).toHaveAttribute("href", "/cases/20?tab=decisions");
  });

  it("offers a retry when the activity cannot be loaded", async () => {
    let down = true;
    route("get", "/api/patients/7/collaboration", () => (down ? fail(500) : ok({ discussions: [], tasks: [], follow_ups: [], flags: [], decisions: [] })));
    renderWithProviders(<Panel tab="flags" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Team activity could not be loaded.");
    down = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/^No open flags/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Decisions" }));
    expect(screen.getByText(/^No decisions are recorded/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Tasks" }));
    expect(screen.getByText("No open tasks or follow-up.")).toBeInTheDocument();
  });
});
