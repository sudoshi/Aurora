import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Drawer } from "../Drawer";
import { Modal } from "../Modal";

/** jsdom has no layout, so every element reports no offsetParent and looks hidden. */
beforeEach(() => { vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(() => document.body); });
afterEach(() => { vi.restoreAllMocks(); });

const KINDS = [["Modal", Modal], ["Drawer", Drawer]] as const;

it("handles Escape in the top dialog and leaves the underlying edit and focus intact", async () => {
  const user = userEvent.setup();
  function Nested() {
    const [editing, setEditing] = useState(true);
    const [confirm, setConfirm] = useState(false);
    return (
      <Drawer open={editing} title="Record" onClose={() => setEditing(false)}>
        <input aria-label="Draft" />
        <button type="button" onClick={() => setConfirm(true)}>Review</button>
        <Modal open={confirm} title="Confirm" onClose={() => setConfirm(false)}>Check this record</Modal>
      </Drawer>
    );
  }
  render(<Nested />);
  await user.type(screen.getByLabelText("Draft"), "Sample note");
  const review = screen.getByRole("button", { name: "Review" });
  await user.click(review);
  expect(screen.getByRole("dialog", { name: "Confirm" })).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog", { name: "Confirm" })).toBeNull();
  expect(review).toHaveFocus();
  expect(screen.getByLabelText("Draft")).toHaveValue("Sample note");
  expect(document.body.style.overflow).toBe("hidden");
  await user.keyboard("{Escape}");
  expect(document.body.style.overflow).toBe("");
});

describe.each(KINDS)("%s", (_, Dialog) => {
  function Example() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Open</button>
        <Dialog open={open} onClose={() => setOpen(false)} title="Details"><input aria-label="First" /><button>Last</button></Dialog>
      </>
    );
  }

  it("keeps Tab inside, and gives focus back when Escape closes it", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("dialog", { name: "Details" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Last" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });
  it("leaves focus in a field when its owner renders again", async () => {
    const user = userEvent.setup();
    const view = () => <Dialog open onClose={() => undefined} title="Details"><input aria-label="First" /></Dialog>;
    const { rerender } = render(view());
    await user.click(screen.getByLabelText("First"));
    rerender(view());
    expect(screen.getByLabelText("First")).toHaveFocus();
  });
});
