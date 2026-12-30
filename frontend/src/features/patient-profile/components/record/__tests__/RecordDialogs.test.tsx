import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { FlagDialog, TaskDialog } from "../RecordDialogs";

type Body = Record<string, unknown>;
const ok = (data: unknown) => HttpResponse.json({ success: true, message: "ok", data }, { status: 201 });

afterEach(() => { resetStores(); server.resetHandlers(); });

describe("FlagDialog", () => {
  it("retries only the records that were not flagged", async () => {
    const sent: Body[] = [];
    let failing = true;
    server.use(http.post("/api/patients/7/flags", async ({ request }) => {
      const body = (await request.json()) as Body;
      sent.push(body);
      return body.record_ref === "condition:2" && failing ? HttpResponse.json({ success: false, message: "Down" }, { status: 500 }) : ok({ id: sent.length });
    }));
    const onClose = vi.fn();
    renderWithProviders(<FlagDialog patientId={7} domain="condition" refs={["condition:1", "condition:2"]} onClose={onClose} />);
    const save = screen.getByRole("button", { name: "Save flag" });
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText("What needs review"), "Conflicting dates");
    await userEvent.selectOptions(screen.getByLabelText("Severity"), "critical");
    await userEvent.click(save);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    failing = false;
    await userEvent.click(screen.getByRole("button", { name: "Save flag" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(sent.map((b) => b.record_ref)).toEqual(["condition:1", "condition:2", "condition:2"]);
    expect(sent[0]).toMatchObject({ domain: "condition", severity: "critical", title: "Conflicting dates" });
  });
});

describe("TaskDialog", () => {
  it("assigns the task to the author unless they clear the box", async () => {
    const sent: Body[] = [];
    server.use(http.post("/api/patients/7/tasks", async ({ request }) => { sent.push((await request.json()) as Body); return ok({ id: 1 }); }));
    useAuthStore.setState({ user: { id: 12, name: "A" } as never });
    const onClose = vi.fn();
    renderWithProviders(<TaskDialog patientId={7} onClose={onClose} />);
    await userEvent.type(screen.getByLabelText("Task"), "Repeat troponin");
    await userEvent.click(screen.getByRole("button", { name: "Save task" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ title: "Repeat troponin", priority: "normal", assigned_to: 12 });
    await userEvent.click(screen.getByLabelText("Assign to me"));
    await userEvent.click(screen.getByRole("button", { name: "Save task" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).not.toHaveProperty("assigned_to");
  });
});
