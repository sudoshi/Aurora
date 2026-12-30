import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, ok, route } from "@/test/api";
import { createMockUser } from "@/test/factories";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import type { PatientFlag, PatientTask } from "../../../types/collaboration";
import { FlagList, WorkList } from "../OpenItems";

const flag = (id: number, flagged_by: number) => ({ id, flagged_by, title: `Flag ${id}`, description: null, severity: "attention", record_ref: "condition:1", created_at: "2026-02-01T12:00:00Z" }) as unknown as PatientFlag;
const task = { id: 4, created_by: 1, title: "Call lab", due_date: null, priority: "normal", status: "pending" } as unknown as PatientTask;

describe("Deleting flags and tasks", () => {
  afterEach(() => resetStores());

  it("offers it to the person who added a flag, and confirms first", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ user: createMockUser({ id: 1, roles: [] }) });
    const deletes = route("delete", "/api/flags/1", (_, count) => (count === 1 ? fail(500, "Server error") : ok(null)));
    renderWithProviders(<FlagList patientId={3} flags={[flag(1, 1), flag(2, 9)]} onOpen={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Delete Flag 2" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete Flag 1" }));
    expect(deletes).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("deletes a task", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ user: createMockUser({ id: 1, roles: [] }) });
    const deletes = route("delete", "/api/tasks/4", () => ok(null));
    renderWithProviders(<WorkList patientId={3} tasks={[task]} followUps={[]} />);
    await user.click(screen.getByRole("button", { name: "Delete Call lab" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deletes).toHaveLength(1));
  });
});
