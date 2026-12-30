import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ok, route } from "@/test/api";
import { member } from "@/test/commons";
import { renderWithProviders, resetStores } from "@/test/utils";
import { MessageComposer } from "../components/chat/MessageComposer";

const people = [member(4, "Ada Quill"), member(5, "Adam Birch"), member(6, "Cleo Wynn")];

function setup(props: Partial<Parameters<typeof MessageComposer>[0]> = {}) {
  const onSend = vi.fn();
  renderWithProviders(<MessageComposer channelName="general" onSend={onSend} members={people} {...props} />);
  return { onSend, user: userEvent.setup(), box: screen.getByRole("textbox", { name: "Message #general" }) as HTMLTextAreaElement, send: screen.getByRole("button", { name: "Send" }) };
}

describe("MessageComposer", () => {
  afterEach(() => resetStores());

  it("sends on Enter, keeps Shift+Enter as a line break, and empties itself", async () => {
    const { onSend, user, box, send } = setup();
    await user.type(box, "   ");
    expect(send).toBeDisabled();
    await user.keyboard("{Enter}");
    expect(onSend).not.toHaveBeenCalled();
    await user.clear(box);
    await user.type(box, "First{Shift>}{Enter}{/Shift}second{Enter}");
    expect(onSend).toHaveBeenCalledExactlyOnceWith("First\nsecond", undefined, undefined);
    expect(box).toHaveValue("");
  });

  it("offers matching people after @ and inserts the chosen one by keyboard", async () => {
    const { onSend, user, box } = setup();
    await user.type(box, "Ask @ad");
    const options = () => within(screen.getByRole("listbox", { name: "People to mention" })).getAllByRole("option");
    expect(options()).toHaveLength(2);
    expect(options()[0]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(options()[1]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Enter}");
    expect(box).toHaveValue("Ask @[5:Adam Birch] ");
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("does not take an email address for a mention, and Escape closes the list", async () => {
    const { user, box } = setup();
    await user.type(box, "mail ada@ad");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.type(box, " @cl");
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(box).toHaveValue("mail ada@ad @cl");
  });

  it.each([["Bold", "stage **two** disease"], ["Italic", "stage *two* disease"], ["Code", "stage `two` disease"]])("wraps only the selected text in %s marks", async (name, expected) => {
    const { user, box } = setup();
    fireEvent.change(box, { target: { value: "stage two disease" } });
    box.setSelectionRange(6, 9);
    await user.click(screen.getByRole("button", { name }));
    expect(box).toHaveValue(expected);
  });

  it("refuses files over 10 MB by name and sends the others without needing text", async () => {
    const { onSend, user, send } = setup();
    const small = new File(["x".repeat(2048)], "notes.txt", { type: "text/plain" });
    const removed = new File(["y"], "old.csv", { type: "text/csv" });
    const large = new File(["z"], "scan.pdf", { type: "application/pdf" });
    Object.defineProperty(large, "size", { value: 10 * 1024 * 1024 + 1 });
    fireEvent.change(screen.getByLabelText("Attach files"), { target: { files: [small, removed, large] } });
    expect(screen.getByRole("alert")).toHaveTextContent("Not attached, over 10 MB: scan.pdf");
    expect(screen.getByText(/notes\.txt \(2\.0 KB\)/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove attachment old.csv" }));
    await user.click(send);
    expect(onSend).toHaveBeenCalledExactlyOnceWith("(file attachment)", undefined, [small]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("links a case or patient once and sends its reference", async () => {
    const searches = route("get", "/api/commons/objects/search", () => ok([{ type: "case", id: 9, name: "Pancreatic mass", description: "Resect?", status: "active" }, { type: "patient", id: 3, name: "SYN-3", description: "SYN-3" }]));
    const { onSend, user, box, send } = setup();
    for (let round = 0; round < 2; round += 1) {
      await user.click(screen.getByRole("button", { name: "Link a case or patient" }));
      const picker = within(screen.getByRole("dialog", { name: "Link a case or patient" }));
      expect(picker.getByText("Type at least two characters.")).toBeInTheDocument();
      await user.type(picker.getByRole("textbox"), "pa");
      await user.click(await picker.findByRole("button", { name: /Pancreatic mass/ }));
    }
    await user.click(screen.getByRole("button", { name: "Link a case or patient" }));
    await user.type(screen.getByRole("textbox", { name: "Search cases and patients" }), "pa");
    await user.click(await screen.findByRole("button", { name: /SYN-3/ }));
    expect(screen.getAllByRole("button", { name: /^Remove link to/ })).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Remove link to SYN-3" }));
    await user.type(box, "See this");
    await user.click(send);
    expect(onSend).toHaveBeenCalledWith("See this", [{ type: "case", id: 9, name: "Pancreatic mass" }], undefined);
    expect(searches[0].query).toEqual({ q: "pa" });
  });

  it("says when a search finds nothing, and closes on a press outside", async () => {
    route("get", "/api/commons/objects/search", () => ok([]));
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Link a case or patient" }));
    await user.type(screen.getByRole("textbox", { name: "Search cases and patients" }), "zz");
    expect(await screen.findByText("No case or patient matches “zz”.")).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
