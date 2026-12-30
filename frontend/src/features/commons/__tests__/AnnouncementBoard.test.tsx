import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { localIso, route, type Sent } from "@/test/api";
import { announcement, channel } from "@/test/commons";
import { createMockUser } from "@/test/factories";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { AnnouncementBoard } from "../components/announcements/AnnouncementBoard";

const channels = [channel(), channel({ id: 2, slug: "tumor-board", name: "Tumor board" })];
const items = [
  announcement(1, { title: "Freezer move", user_id: 1, is_pinned: true, category: "policy", expires_at: localIso(2027, 1, 9, 17, 30) }),
  announcement(2, { title: "New assay", channel_id: 2, is_bookmarked: true, category: "study_recruitment" }),
];

describe("AnnouncementBoard", () => {
  let lists: Sent[];
  beforeEach(() => {
    useAuthStore.setState({ user: createMockUser({ id: 1 }) });
    lists = route("get", "/api/commons/announcements", ({ query }) => HttpResponse.json({ data: query.category === "milestone" ? [] : items }));
  });
  afterEach(() => resetStores());

  it("lets people change only their own announcements", async () => {
    renderWithProviders(<AnnouncementBoard channels={channels} />);
    const mine = within((await screen.findByRole("heading", { name: "Freezer move" })).closest("article") as HTMLElement);
    expect(mine.getByText("Pinned")).toBeInTheDocument();
    expect(mine.getByText(/shown until Jan 9, 2027/)).toBeInTheDocument();
    expect(mine.getByRole("button", { name: "Edit Freezer move" })).toBeInTheDocument();
    const other = within(screen.getByRole("heading", { name: "New assay" }).closest("article") as HTMLElement);
    expect(other.getByText(/in #tumor-board/)).toBeInTheDocument();
    expect(other.getByRole("button", { name: "Remove New assay from saved" })).toHaveAttribute("aria-pressed", "true");
    expect(other.queryByRole("button", { name: /^(Edit|Delete)/ })).not.toBeInTheDocument();
  });

  it("filters by audience and category on the server and by saved in the page", async () => {
    const user = userEvent.setup();
    const bookmarks = route("post", "/api/commons/announcements/:id/bookmark", () => HttpResponse.json({ data: { bookmarked: true } }));
    renderWithProviders(<AnnouncementBoard channels={channels} />);
    await user.click(await screen.findByRole("button", { name: "Save Freezer move" }));
    await waitFor(() => expect(bookmarks[0]?.path).toBe("/api/commons/announcements/1/bookmark"));
    await user.click(screen.getByRole("button", { name: "Saved" }));
    expect(screen.queryByRole("heading", { name: "Freezer move" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "New assay" })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Audience"), "tumor-board");
    await user.selectOptions(screen.getByLabelText("Category"), "milestone");
    expect(await screen.findByText("Nothing saved")).toBeInTheDocument();
    expect(lists.at(-1)?.query).toEqual({ channel: "tumor-board", category: "milestone" });
    await user.click(screen.getByRole("button", { name: "Saved" }));
    expect(screen.getByText("No announcements")).toBeInTheDocument();
  });

  it("posts to one channel with the expiry as an instant", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/commons/announcements", () => HttpResponse.json({ data: items[0] }, { status: 201 }));
    renderWithProviders(<AnnouncementBoard channels={channels} />);
    await user.click(screen.getByRole("button", { name: "New announcement" }));
    const dialog = within(screen.getByRole("dialog"));
    await user.type(dialog.getByLabelText("Title"), " Clinic closed ");
    expect(dialog.getByRole("button", { name: "Post" })).toBeDisabled();
    await user.type(dialog.getByLabelText("Text"), "On Friday");
    await user.selectOptions(dialog.getByLabelText("Audience"), "tumor-board");
    fireEvent.change(dialog.getByLabelText(/Stop showing after/), { target: { value: "2027-03-01T08:15" } });
    await user.click(dialog.getByLabelText("Keep at the top"));
    await user.click(dialog.getByRole("button", { name: "Post" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(posts[0].body).toEqual({ title: "Clinic closed", body: "On Friday", category: "general", is_pinned: true, channel_slug: "tumor-board", expires_at: localIso(2027, 3, 1, 8, 15) });
    expect(lists.length).toBeGreaterThan(1);
  });

  it("shows the stored expiry in local time when editing, and can remove it", async () => {
    const user = userEvent.setup();
    const patches = route("patch", "/api/commons/announcements/1", (_, count) => (count === 1 ? HttpResponse.json({ message: "Invalid.", errors: { title: ["The title is too long."] } }, { status: 422 }) : HttpResponse.json({ data: items[0] })));
    renderWithProviders(<AnnouncementBoard channels={channels} />);
    await user.click(await screen.findByRole("button", { name: "Edit Freezer move" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.queryByLabelText("Audience")).not.toBeInTheDocument();
    const expires = dialog.getByLabelText(/Stop showing after/);
    expect(expires).toHaveValue("2027-01-09T17:30");
    fireEvent.change(expires, { target: { value: "" } });
    await user.click(dialog.getByRole("button", { name: "Save" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("The title is too long.");
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(patches[1].body).toEqual({ title: "Freezer move", body: "Text", category: "policy", is_pinned: true, expires_at: null });
  });

  it("deletes after confirmation and explains a refusal", async () => {
    const user = userEvent.setup();
    route("delete", "/api/commons/announcements/1", (_, count) => (count === 1 ? HttpResponse.json({ message: "You can only delete your own announcements." }, { status: 403 }) : HttpResponse.json({ data: { deleted: true } })));
    renderWithProviders(<AnnouncementBoard channels={channels} />);
    await user.click(await screen.findByRole("button", { name: "Delete Freezer move" }));
    const dialog = within(screen.getByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Delete" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("You can only delete your own announcements.");
    await user.click(dialog.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
