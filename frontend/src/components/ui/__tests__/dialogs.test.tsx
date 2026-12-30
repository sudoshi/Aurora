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
