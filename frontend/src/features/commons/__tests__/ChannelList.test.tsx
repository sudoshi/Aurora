import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { localIso, ok, route } from "@/test/api";
import { channel } from "@/test/commons";
import { renderWithProviders, resetStores } from "@/test/utils";
import { Where } from "@/test/Where";
import { ChannelList } from "../components/sidebar/ChannelList";

describe("Channel list", () => {
  beforeEach(() => {
    route("get", "/api/commons/channels/unread", () => HttpResponse.json({ data: {} }));
    route("get", "/api/commons/dm", () => HttpResponse.json({ data: [] }));
  });
  afterEach(() => resetStores());

  it("starts a conversation with a colleague who is not online", async () => {
    const user = userEvent.setup();
    route("get", "/api/people", () => ok([{ id: 8, name: "Dov Sands" }]));
    const posts = route("post", "/api/commons/dm", () => HttpResponse.json({ data: channel({ slug: "dm-1-8", type: "dm" }) }, { status: 201 }));
    renderWithProviders(<><ChannelList channels={[]} activeSlug={null} /><Where /></>, { initialRoute: "/commons/general" });
    await user.click(screen.getByRole("button", { name: "New message" }));
    await user.type(screen.getByLabelText("To"), "dov");
    await user.click(await screen.findByRole("option", { name: "Dov Sands" }));
    await waitFor(() => expect(screen.getByLabelText("Address")).toHaveTextContent("/commons/dm-1-8"));
    expect(posts[0].body).toEqual({ user_id: 8 });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("restores an archived channel only for someone who manages it", async () => {
    const user = userEvent.setup();
    const archived_at = localIso(2026, 3, 1);
    const lists = route("get", "/api/commons/channels", () => HttpResponse.json({ data: [channel({ id: 4, slug: "trials", archived_at, can_restore: true }), channel({ id: 5, slug: "old", archived_at, can_restore: false })] }));
    route("post", "/api/commons/channels/trials/restore", (_, count) => (count === 1 ? HttpResponse.json({ message: "Not allowed." }, { status: 403 }) : HttpResponse.json({ data: {} })));
    renderWithProviders(<><ChannelList channels={[]} activeSlug={null} /><Where /></>, { initialRoute: "/commons/general" });
    await user.click(screen.getByRole("button", { name: "Archived channels" }));
    const dialog = within(screen.getByRole("dialog"));
    const restore = await dialog.findByRole("button", { name: "Restore #trials" });
    expect(lists[0].query).toEqual({ archived: "1" });
    expect(dialog.queryByRole("button", { name: "Restore #old" })).not.toBeInTheDocument();
    await user.click(restore);
    expect(await dialog.findByRole("alert")).toHaveTextContent("Not allowed.");
    await user.click(restore);
    await waitFor(() => expect(screen.getByLabelText("Address")).toHaveTextContent("/commons/trials"));
  });
});
