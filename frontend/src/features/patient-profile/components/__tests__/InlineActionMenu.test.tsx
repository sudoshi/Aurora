import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ok, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { InlineActionMenu } from "../InlineActionMenu";
import { RecordPanelContext } from "../record/RecordPanelContext";

afterEach(() => resetStores());

const menu = <InlineActionMenu recordRef="condition:4" domain="condition" patientId={7} label="Aortic stenosis" />;
const trigger = () => screen.getAllByRole("button")[0];

describe("InlineActionMenu", () => {
  it("moves through its items with the arrow keys and gives focus back on Escape", async () => {
    const user = userEvent.setup();
    renderWithProviders(<RecordPanelContext value={{ openPanel: vi.fn() }}>{menu}</RecordPanelContext>);
    await user.click(trigger());
    const [flag, task, discuss] = screen.getAllByRole("menuitem");
    expect(flag).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(task).toHaveFocus();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(flag).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(discuss).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it("closes when the reader clicks or scrolls elsewhere", async () => {
    const user = userEvent.setup();
    renderWithProviders(<>{menu}<p>Elsewhere</p></>);
    await user.click(trigger());
    await user.click(screen.getByText("Elsewhere"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    await user.click(trigger());
    fireEvent.scroll(window);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("creates a task tied to the record", async () => {
    const sent = route("post", "/api/patients/7/tasks", () => ok({ id: 1 }, 201));
    const user = userEvent.setup();
    renderWithProviders(menu);
    await user.click(trigger());
    expect(screen.queryByRole("menuitem", { name: "Discuss" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Create task" }));
    expect(screen.getByRole("dialog", { name: "Create task" })).toHaveTextContent("Aortic stenosis");
    await user.type(screen.getByLabelText("Task"), "Order echo");
    fireEvent.change(screen.getByLabelText("Due date"), { target: { value: "2027-02-01" } });
    await user.selectOptions(screen.getByLabelText("Priority"), "urgent");
    await user.click(screen.getByRole("button", { name: "Save task" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sent[0].body).toEqual({ title: "Order echo", domain: "condition", record_ref: "condition:4", due_date: "2027-02-01", priority: "urgent" });
  });

  it("flags the record, and opens the discussion about it", async () => {
    const sent = route("post", "/api/patients/7/flags", () => ok({ id: 1 }, 201));
    const openPanel = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<RecordPanelContext value={{ openPanel }}>{menu}</RecordPanelContext>);
    await user.click(trigger());
    await user.click(screen.getByRole("menuitem", { name: "Flag for review" }));
    await user.type(screen.getByLabelText("What needs review"), "Onset date");
    await user.click(screen.getByRole("button", { name: "Save flag" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toEqual({ domain: "condition", record_ref: "condition:4", severity: "attention", title: "Onset date" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(trigger());
    await user.click(screen.getByRole("menuitem", { name: "Discuss" }));
    expect(openPanel).toHaveBeenCalledExactlyOnceWith("discuss", ["condition:4"]);
  });
});
