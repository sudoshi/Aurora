import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { localIso, route } from "@/test/api";
import { channel, member, message } from "@/test/commons";
import { renderWithProviders, resetStores } from "@/test/utils";
import { Where } from "@/test/Where";
import { ToastContainer } from "@/components/ui/Toast";
import { MessageItem } from "../components/chat/MessageItem";
import { MessageList } from "../components/chat/MessageList";
import { ChannelList } from "../components/sidebar/ChannelList";
import { plainText } from "../utils/text";
import { clockTime, dayLabel } from "../utils/time";

const own = message(5, { user: { id: 1, name: "Ada Quill" }, body: "Original" });
const item = (props: Partial<Parameters<typeof MessageItem>[0]> = {}) => <MessageItem message={own} slug="general" currentUserId={1} {...props} />;
const menu = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "Message actions" }));
  return screen.getAllByRole("menuitem").map((entry) => entry.textContent);
};

describe("One message", () => {
  afterEach(() => resetStores());

  it("lets authors edit and delete, channel managers delete, and others neither", async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(item());
    expect(await menu(user)).toEqual(["Pin to channel", "Request review", "Edit", "Delete"]);
    unmount();
    const second = renderWithProviders(item({ currentUserId: 9, isAdmin: true }));
    expect(await menu(user)).toEqual(["Pin to channel", "Request review", "Delete"]);
    second.unmount();
    renderWithProviders(item({ currentUserId: 9 }));
    expect(await menu(user)).toEqual(["Pin to channel", "Request review"]);
  });

  it("saves an edit on Enter, sends nothing when unchanged, and drops it on Escape", async () => {
    const user = userEvent.setup();
    const patches = route("patch", "/api/commons/messages/5", (_, count) => (count === 1 ? HttpResponse.json({ message: "You can only edit your own messages." }, { status: 403 }) : HttpResponse.json({ data: own })));
    renderWithProviders(item());
    const edit = async () => { await menu(user); await user.click(screen.getByRole("menuitem", { name: "Edit" })); return screen.getByLabelText("Edit message"); };
    await user.type(await edit(), "{Enter}");
    expect(screen.queryByLabelText("Edit message")).not.toBeInTheDocument();
    await user.type(await edit(), " lost{Escape}");
    expect(screen.queryByLabelText("Edit message")).not.toBeInTheDocument();
    expect(patches).toHaveLength(0);
    const box = await edit();
    expect(box).toHaveValue("Original");
    await user.type(box, " plus{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("You can only edit your own messages.");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByLabelText("Edit message")).not.toBeInTheDocument());
    expect(patches[1].body).toEqual({ body: "Original plus" });
  });

  it("deletes after confirmation, pins, and asks one person for a review", async () => {
    const user = userEvent.setup();
    const deletes = route("delete", "/api/commons/messages/5", () => HttpResponse.json({ data: {} }));
    const pins = route("post", "/api/commons/channels/general/pins", (_, count) => (count === 1 ? HttpResponse.json({ data: {} }, { status: 201 }) : HttpResponse.json({ message: "This action is unauthorized." }, { status: 422 })));
    const reviews = route("post", "/api/commons/channels/general/reviews", () => HttpResponse.json({ data: {} }, { status: 201 }));
    route("get", "/api/commons/channels/general/members", () => HttpResponse.json({ data: [member(1, "Ada Quill"), member(3, "Cleo Wynn")] }));
    renderWithProviders(<>{item()}<ToastContainer /></>);
    await menu(user);
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(deletes).toHaveLength(0);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    for (const text of ["Pinned to the channel", "This action is unauthorized."]) {
      await menu(user);
      await user.click(screen.getByRole("menuitem", { name: "Pin to channel" }));
      expect(await screen.findByText(text)).toBeInTheDocument();
    }
    expect(pins[0].body).toEqual({ message_id: 5 });
    await menu(user);
    await user.click(screen.getByRole("menuitem", { name: "Request review" }));
    const dialog = within(screen.getByRole("dialog"));
    await dialog.findByRole("option", { name: "Cleo Wynn" });
    expect(dialog.queryByRole("option", { name: "Ada Quill" })).not.toBeInTheDocument();
    await user.selectOptions(dialog.getByLabelText("Reviewer"), "Cleo Wynn");
    await user.click(dialog.getByRole("button", { name: "Request review" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(reviews[0].body).toEqual({ message_id: 5, reviewer_id: 3 });
  });

  it("hides the text and tools of a deleted message but keeps its replies reachable", () => {
    renderWithProviders(item({ message: { ...own, deleted_at: localIso(2026, 4, 7), is_edited: true, reply_count: 1 } }));
    expect(screen.getByText("[message deleted]")).toBeInTheDocument();
    expect(screen.queryByText("Original")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Message actions" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1 reply" })).toBeInTheDocument();
  });

  it("shows the other messages about a linked case, and toggles a reaction", async () => {
    const user = userEvent.setup();
    route("get", "/api/commons/objects/case/9/discussions", () => HttpResponse.json({ data: [{ id: 70, body: "Earlier **note**", user: { id: 2, name: "Bea Holt" }, channel: { id: 2, slug: "labs", name: "Labs" }, created_at: localIso(2026, 2, 1) }] }));
    const reactions = route("post", "/api/commons/messages/5/reactions", () => HttpResponse.json({ data: {} }));
    renderWithProviders(item({ message: { ...own, object_references: [{ id: 1, message_id: 5, referenceable_type: "case", referenceable_id: 9, display_name: "Pancreatic mass" }], reactions: { thumbsup: { count: 2, users: [{ id: 2, name: "Bea Holt" }], reacted: false }, unknown: { count: 4, users: [], reacted: false } } } }));
    const pills = screen.getAllByRole("button", { pressed: false });
    expect(pills).toHaveLength(1);
    await user.click(pills[0]);
    await waitFor(() => expect(reactions[0]?.body).toEqual({ emoji: "thumbsup" }));
    await user.click(screen.getByRole("button", { name: "Case: Pancreatic mass" }));
    const drawer = within(screen.getByRole("dialog", { name: "Pancreatic mass" }));
    expect(await drawer.findByRole("link", { name: /Earlier note/ })).toHaveAttribute("href", "/commons/labs?highlight=70");
    expect(drawer.getByRole("link", { name: "Open case" })).toHaveAttribute("href", "/cases/9");
  });
});

describe("The message list", () => {
  beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); });
  afterEach(() => { resetStores(); vi.useRealTimers(); });
  const texts = () => [...document.querySelectorAll(".msg-day, .msg-main .msg-by + *")].map((node) => node.textContent);

  it("turns newest-first data into days, with one line before the first unread message of someone else", () => {
    const day = (id: number, date: number, hour: number, user = 2) => message(id, { created_at: localIso(2026, 4, date, hour), user: { id: user, name: "P" } });
    renderWithProviders(<MessageList messages={[day(4, 7, 12), day(3, 7, 11), day(2, 7, 10, 1), day(1, 6, 9)]} isLoading={false} slug="general" currentUserId={1} lastReadAt={localIso(2026, 4, 7, 9)} />);
    expect(texts()).toEqual(["Monday, April 6, 2026", "Message 1", "Tuesday, April 7, 2026", "Message 2", "New messages", "Message 3", "Message 4"]);
  });

  it("marks a linked message for two seconds and then drops it from the address", () => {
    vi.useFakeTimers();
    renderWithProviders(<><MessageList messages={[message(2), message(1)]} isLoading={false} slug="general" currentUserId={1} /><Where /></>, { initialRoute: "/commons/general?highlight=1&x=1" });
    const row = screen.getByText("Message 1").closest(".msg-highlight");
    expect(row).not.toBeNull();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(row).not.toHaveClass("msg-highlight");
    expect(screen.getByLabelText("Address")).toHaveTextContent("/commons/general?x=1");
  });
});

describe("The channel list", () => {
  afterEach(() => resetStores());
  const channels = [channel(), channel({ id: 2, slug: "labs", name: "Labs" }), channel({ id: 3, slug: "case-3", name: "Case 3", type: "case" }), channel({ id: 4, slug: "ask-abby", name: "Ask Abby" })];

  it("groups channels, caps unread counts and hides the count of the open channel", async () => {
    const user = userEvent.setup();
    route("get", "/api/commons/channels/unread", () => HttpResponse.json({ data: [{ channel_id: 1, unread: 7 }, { channel_id: 2, unread: 140 }, { channel_id: 9, unread: 2 }] }));
    route("get", "/api/commons/dm", () => HttpResponse.json({ data: [{ id: 9, slug: "dm-9", other_user: null, last_message_at: null, members_count: 1 }] }));
    renderWithProviders(<><ChannelList channels={channels} activeSlug="general" /><Where /></>);
    expect(await screen.findByRole("button", { name: /# labs\s?99\+/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "# general" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Case channels")).toBeInTheDocument();
    expect(screen.queryByText("# ask-abby")).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Former user/ }));
    expect(screen.getByLabelText("Address")).toHaveTextContent("/commons/dm-9");
    await user.type(screen.getByLabelText("Find a channel"), "zzz");
    expect(screen.getByText("No channel matches.")).toBeInTheDocument();
    expect(screen.queryByText("Case channels")).not.toBeInTheDocument();
  });

  it("derives the address of a new channel from its name", async () => {
    const user = userEvent.setup();
    route("get", "/api/commons/channels/unread", () => HttpResponse.json({ data: [] }));
    route("get", "/api/commons/dm", () => HttpResponse.json({ data: [] }));
    const posts = route("post", "/api/commons/channels", (_, count) => (count === 1 ? HttpResponse.json({ message: "Invalid.", errors: { slug: ["The slug has already been taken."] } }, { status: 422 }) : HttpResponse.json({ data: channel({ slug: "liver-pancreas-mdt" }) }, { status: 201 })));
    renderWithProviders(<><ChannelList channels={channels} activeSlug={null} /><Where /></>);
    await user.click(screen.getByRole("button", { name: "Create channel" }));
    const dialog = within(screen.getByRole("dialog"));
    await user.type(dialog.getByLabelText("Name"), "!!");
    expect(dialog.getByRole("button", { name: "Create channel" })).toBeDisabled();
    await user.type(dialog.getByLabelText("Name"), " Liver & Pancreas -- MDT ");
    expect(dialog.getByText("People will see it as #liver-pancreas-mdt.")).toBeInTheDocument();
    await user.selectOptions(dialog.getByLabelText("Who can read it"), "private");
    await user.click(dialog.getByRole("button", { name: "Create channel" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("The slug has already been taken.");
    await user.click(dialog.getByRole("button", { name: "Create channel" }));
    await waitFor(() => expect(screen.getByLabelText("Address")).toHaveTextContent("/commons/liver-pancreas-mdt"));
    expect(posts[1].body).toEqual({ name: "!! Liver & Pancreas -- MDT", slug: "liver-pancreas-mdt", visibility: "private" });
  });
});

describe("Commons text helpers", () => {
  it("strips Markdown marks and mention ids from an excerpt", () => {
    expect(plainText("## Plan\n- **Start** `x` for @[12:Ada Quill]\n> __quote__")).toBe("Plan\nStart x for @Ada Quill\nquote");
  });
  it("names today, yesterday and older days", () => {
    const now = new Date(2026, 2, 1, 0, 30);
    expect(dayLabel(localIso(2026, 3, 1, 0, 5), now)).toBe("Today");
    expect(dayLabel(localIso(2026, 2, 28, 23, 59), now)).toBe("Yesterday");
    expect(dayLabel(localIso(2026, 2, 27), now)).toBe("Friday, February 27, 2026");
    expect(clockTime(localIso(2026, 2, 27, 14, 5))).toBe("2:05 PM");
  });
});
