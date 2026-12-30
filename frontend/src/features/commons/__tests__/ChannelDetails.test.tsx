import { afterEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { localIso, ok, route } from "@/test/api";
import { channel, member, review } from "@/test/commons";
import { renderWithProviders, resetStores } from "@/test/utils";
import { Where } from "@/test/Where";
import { ToastContainer } from "@/components/ui/Toast";
import { ChannelSettings } from "../components/rightpanel/ChannelSettings";
import { MemberList } from "../components/rightpanel/MemberList";
import { RightPanel, type DetailsTab } from "../components/rightpanel/RightPanel";

const owner = member(1, "Ada Quill", { role: "owner" });
const admin = member(2, "Bea Holt", { role: "admin" });
const plain = member(3, "Cleo Wynn");
const secret = channel({ id: 7, slug: "case-7", name: "Case 7", visibility: "private", description: "Old text" });

describe("Channel settings", () => {
  afterEach(() => resetStores());

  it("saves the details for someone who manages the channel", async () => {
    const user = userEvent.setup();
    const patches = route("patch", "/api/commons/channels/case-7", (_, count) => (count === 1 ? HttpResponse.json({ data: secret }) : HttpResponse.json({ message: "The name has already been taken." }, { status: 422 })));
    renderWithProviders(<ChannelSettings channel={secret} currentMember={admin} />);
    await user.clear(screen.getByLabelText("Description"));
    await user.type(screen.getByLabelText("Name"), " review ");
    await user.selectOptions(screen.getByLabelText("Who can read it"), "public");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(patches[0].body).toEqual({ name: "Case 7 review", description: "", visibility: "public" });
    await user.type(screen.getByLabelText("Name"), "x");
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The name has already been taken.");
  });

  it("gives an ordinary member notifications and Leave, nothing more", async () => {
    const user = userEvent.setup();
    const patches = route("patch", "/api/commons/channels/case-7/members/103", () => HttpResponse.json({ data: plain }));
    const leaves = route("delete", "/api/commons/channels/case-7/members/103", () => HttpResponse.json({ data: { removed: true } }));
    renderWithProviders(<><ChannelSettings channel={secret} currentMember={plain} /><Where /></>, { initialRoute: "/commons/case-7" });
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Archive channel" })).not.toBeInTheDocument();
    expect(screen.getByText(/Only the members can read this channel/)).toBeInTheDocument();
    expect(screen.getByLabelText("Every message")).toBeChecked();
    await user.click(screen.getByLabelText("Mentions and replies to me"));
    await waitFor(() => expect(patches[0]?.body).toEqual({ notification_preference: "mentions" }));
    await user.click(screen.getByRole("button", { name: "Leave channel" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Someone who manages it has to add you again");
    await user.click(screen.getByRole("button", { name: "Leave" }));
    await waitFor(() => expect(screen.getByLabelText("Address")).toHaveTextContent("/commons/general"));
    expect(leaves).toHaveLength(1);
  });

  it("archives only after confirmation and stays put when refused", async () => {
    const user = userEvent.setup();
    const archives = route("post", "/api/commons/channels/case-7/archive", (_, count) => (count === 1 ? HttpResponse.json({ message: "Only the owner can archive." }, { status: 403 }) : HttpResponse.json({ data: { archived: true } })));
    renderWithProviders(<><ChannelSettings channel={secret} currentMember={owner} /><Where /></>, { initialRoute: "/commons/case-7" });
    await user.click(screen.getByRole("button", { name: "Archive channel" }));
    expect(archives).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Archive" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only the owner can archive.");
    expect(screen.getByLabelText("Address")).toHaveTextContent("/commons/case-7");
    await user.click(screen.getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(screen.getByLabelText("Address")).toHaveTextContent("/commons/general"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not let anyone leave a direct conversation", () => {
    renderWithProviders(<ChannelSettings channel={channel({ type: "dm" })} currentMember={plain} />);
    expect(screen.queryByRole("button", { name: "Leave channel" })).not.toBeInTheDocument();
  });
});

describe("Channel members", () => {
  afterEach(() => resetStores());

  it("lists owners first and lets a manager remove anyone but the owner", async () => {
    const user = userEvent.setup();
    const deletes = route("delete", "/api/commons/channels/case-7/members/103", () => HttpResponse.json({ data: {} }));
    renderWithProviders(<><MemberList channel={secret} members={[plain, admin, owner]} currentMember={admin} onlineUsers={[{ id: 3, name: "Cleo Wynn" }]} /><ToastContainer /></>);
    expect(screen.getAllByRole("listitem").map((item) => item.querySelector(".row-title")?.textContent)).toEqual(["Ada Quill", "Bea Holt (you)", "Cleo Wynn"]);
    expect(screen.getByText("Cleo Wynn").parentElement).toHaveTextContent("online");
    expect(screen.queryByRole("button", { name: "Remove Ada Quill" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Write to Bea Holt" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove Cleo Wynn" }));
    expect(await screen.findByText("Cleo Wynn was removed from #case-7")).toBeInTheDocument();
    expect(deletes).toHaveLength(1);
  });

  it("offers a manager of a private channel only the people not in it", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/commons/channels/case-7/members", (_, count) => (count === 1 ? HttpResponse.json({ message: "Already a member." }, { status: 422 }) : HttpResponse.json({ data: member(8, "Dov Sands") }, { status: 201 })));
    route("get", "/api/people", () => ok([{ id: 8, name: "Dov Sands" }, { id: 3, name: "Cleo Wynn" }]));
    renderWithProviders(<MemberList channel={secret} members={[owner, plain]} currentMember={owner} onlineUsers={[]} />);
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    await user.type(screen.getByLabelText("Add a person"), "nn");
    await user.click(await screen.findByRole("option", { name: "Dov Sands" }));
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Already a member.");
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(screen.getByLabelText("Add a person")).toHaveValue(""));
    expect(screen.queryByRole("option", { name: "Cleo Wynn" })).not.toBeInTheDocument();
    expect(posts[1].body).toEqual({ user_id: 8 });
  });

  it("opens a direct conversation, and shows no management to a member", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/commons/dm", () => HttpResponse.json({ data: channel({ slug: "dm-1-3", type: "dm" }) }, { status: 201 }));
    renderWithProviders(<><MemberList channel={secret} members={[owner, plain]} currentMember={plain} onlineUsers={[]} /><Where /></>);
    expect(screen.queryByLabelText("Add a person")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Write to Ada Quill" }));
    await waitFor(() => expect(screen.getByLabelText("Address")).toHaveTextContent("/commons/dm-1-3"));
    expect(posts[0].body).toEqual({ user_id: 1 });
  });
});

describe("Channel detail tabs", () => {
  afterEach(() => resetStores());
  const panel = (activeTab: DetailsTab) => renderWithProviders(<><RightPanel channel={channel()} activeTab={activeTab} onTabChange={() => undefined} onClose={() => undefined} members={[owner]} currentMember={owner} onlineUsers={[]} /><Where /></>, { initialRoute: "/commons/general" });

  it("separates waiting from resolved reviews and needs a comment to ask for changes", async () => {
    const user = userEvent.setup();
    route("get", "/api/commons/channels/general/reviews", () => HttpResponse.json({ data: [
      review(1, { reviewer: { id: 3, name: "Cleo Wynn" } }),
      review(2, { status: "changes_requested", comment: "Add the margin", reviewer: { id: 3, name: "Cleo Wynn" }, resolved_at: localIso(2026, 4, 7, 8, 0), message: undefined, requester: undefined }),
    ] }));
    const patches = route("patch", "/api/commons/reviews/1/resolve", (_, count) => (count === 1 ? HttpResponse.json({ data: review(1) }) : HttpResponse.json({}, { status: 500 })));
    panel("reviews");
    const waiting = within((await screen.findByRole("heading", { name: "Waiting (1)" })).parentElement as HTMLElement);
    expect(waiting.getByText("Plan 1")).toBeInTheDocument();
    expect(waiting.getByText(/Asked by Bea Holt of Cleo Wynn/)).toBeInTheDocument();
    const resolved = screen.getByRole("heading", { name: "Resolved (1)" }).parentElement as HTMLElement;
    expect(resolved).toHaveTextContent("The message was deleted.");
    expect(resolved).toHaveTextContent("Asked by a former user");
    expect(resolved).toHaveTextContent("Cleo Wynn, Apr 7, 2026, 8:00 AM: “Add the margin”");
    expect(within(resolved).queryByRole("button")).not.toBeInTheDocument();
    await user.click(waiting.getByRole("button", { name: "Ask for changes" }));
    expect(waiting.getByRole("button", { name: "Send" })).toBeDisabled();
    await user.type(waiting.getByLabelText("What needs to change"), " Dose ");
    await user.click(waiting.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(patches[0]?.body).toEqual({ status: "changes_requested", comment: "Dose" }));
    await user.click(waiting.getByRole("button", { name: "Cancel" }));
    await user.click(await waiting.findByRole("button", { name: "Approve" }));
    expect(await waiting.findByRole("alert")).toHaveTextContent("The review was not saved. Try again.");
    expect(patches[1].body).toEqual({ status: "approved", comment: null });
  });

  it("points to a pinned message and unpins it", async () => {
    const user = userEvent.setup();
    let pins = [{ id: 5, message: { id: 44, body: "# Read **this** @[2:Bea Holt]", user: { id: 2, name: "Bea Holt" }, created_at: localIso(2026, 1, 1) }, pinned_by: { id: 1, name: "Ada Quill" }, pinned_at: localIso(2026, 1, 2) }];
    route("get", "/api/commons/channels/general/pins", () => HttpResponse.json({ data: pins }));
    const deletes = route("delete", "/api/commons/channels/general/pins/5", () => { pins = []; return HttpResponse.json({ data: { unpinned: true } }); });
    panel("pinned");
    await user.click(await screen.findByRole("button", { name: /Read this @Bea Holt.*pinned Jan 2, 2026 by Ada Quill/ }));
    expect(screen.getByLabelText("Address")).toHaveTextContent("/commons/general?highlight=44");
    await user.click(screen.getByRole("button", { name: "Unpin message" }));
    expect(await screen.findByText(/^No pinned messages/)).toBeInTheDocument();
    expect(deletes).toHaveLength(1);
  });

  it("searches this channel, or all of them, from two characters on", async () => {
    const user = userEvent.setup();
    const searches = route("get", "/api/commons/messages/search", ({ query }) => HttpResponse.json({ data: query.channel ? [] : [{ id: 61, body: "`EGFR` result", user: { id: 2, name: "Bea Holt" }, channel: { id: 2, slug: "labs", name: "Labs" }, created_at: localIso(2026, 2, 2, 10, 0) }] }));
    panel("search");
    await user.type(screen.getByLabelText("Search messages"), "E");
    expect(screen.getByText(/Type at least two characters/)).toBeInTheDocument();
    expect(searches).toHaveLength(0);
    await user.type(screen.getByLabelText("Search messages"), "G");
    expect(await screen.findByText("No message matches “EG”.")).toBeInTheDocument();
    await user.click(screen.getByLabelText("All channels"));
    const hit = await screen.findByRole("link", { name: /EGFR result/ });
    expect(hit).toHaveAttribute("href", "/commons/labs?highlight=61");
    expect(searches.map(({ query }) => query)).toEqual([{ q: "EG", channel: "general" }, { q: "EG" }]);
  });

  it("reports activity that cannot be loaded", async () => {
    route("get", "/api/commons/channels/general/activities", () => HttpResponse.json({}, { status: 500 }));
    panel("activity");
    expect(await screen.findByRole("alert")).toHaveTextContent("The activity could not be loaded.");
  });
});
