import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { localIso, route, type Sent } from "@/test/api";
import { article } from "@/test/commons";
import { createMockUser } from "@/test/factories";
import { renderWithProviders, resetStores } from "@/test/utils";
import { Where } from "@/test/Where";
import { useAuthStore } from "@/stores/authStore";
import { WikiPage } from "../components/wiki/WikiPage";

const second = article({ id: 2, title: "Meeting rota", slug: "meeting-rota", tags: ["rota", "protocol"], created_by: 2, author: { id: 2, name: "Bea Holt" } });
const page = <><WikiPage /><Where /></>;

describe("WikiPage", () => {
  let lists: Sent[];
  beforeEach(() => {
    useAuthStore.setState({ user: createMockUser({ id: 1 }) });
    lists = route("get", "/api/commons/wiki", ({ query }) => HttpResponse.json({ data: query.q ? [] : query.tag === "rota" ? [second] : [article(), second] }));
    route("get", "/api/commons/wiki/biopsy-routine", () => HttpResponse.json({ data: article({ updated_at: localIso(2026, 5, 1, 9, 0), last_editor: { id: 2, name: "Bea Holt" } }) }));
    route("get", "/api/commons/wiki/meeting-rota", () => HttpResponse.json({ data: second }));
  });
  afterEach(() => resetStores());

  it("filters by tag, searches, and tells no match from no articles", async () => {
    const user = userEvent.setup();
    renderWithProviders(page);
    await user.click(await screen.findByRole("button", { name: "rota" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Biopsy routine/ })).not.toBeInTheDocument());
    expect(lists.at(-1)?.query).toEqual({ tag: "rota" });
    expect(await screen.findByRole("button", { name: "rota" })).toHaveAttribute("aria-pressed", "true");
    await user.type(screen.getByLabelText("Search articles"), "xy");
    expect(await screen.findByText("No article matches")).toBeInTheDocument();
    expect(lists.at(-1)?.query).toEqual({ q: "xy", tag: "rota" });
    await user.click(screen.getByRole("button", { name: "rota" }));
    await user.clear(screen.getByLabelText("Search articles"));
    expect(await screen.findByRole("button", { name: /Biopsy routine/ })).toBeInTheDocument();
  });

  it("opens an article at a linkable address and offers Delete only to its author", async () => {
    const user = userEvent.setup();
    renderWithProviders(page, { initialRoute: "/commons/general?view=wiki" });
    await user.click(await screen.findByRole("button", { name: /Meeting rota/ }));
    expect(await screen.findByRole("heading", { name: "Meeting rota" })).toBeInTheDocument();
    expect(screen.getByLabelText("Address")).toHaveTextContent("/commons/general?view=wiki&article=meeting-rota");
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "All articles" }));
    await user.click(await screen.findByRole("button", { name: /Biopsy routine/ }));
    expect(await screen.findByText("Last changed by Bea Holt, May 1, 2026, 9:00 AM")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("publishes a new article with clean tags and opens it", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/commons/wiki", () => HttpResponse.json({ data: article() }, { status: 201 }));
    renderWithProviders(page);
    await user.click(screen.getByRole("button", { name: "New article" }));
    await user.click(screen.getByRole("button", { name: "Preview" }));
    expect(screen.getByText("Nothing written yet.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Write" }));
    await user.type(screen.getByLabelText("Title"), "Biopsy routine");
    await user.type(screen.getByLabelText("Text"), "**Fast** first");
    await user.type(screen.getByLabelText("Tags"), "protocol, , biopsy,protocol");
    await user.click(screen.getByRole("button", { name: "Preview" }));
    expect(screen.getByText("Fast").tagName).toBe("STRONG");
    await user.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(screen.getByLabelText("Address")).toHaveTextContent("article=biopsy-routine"));
    expect(posts[0].body).toEqual({ title: "Biopsy routine", body: "**Fast** first", tags: ["protocol", "biopsy"] });
  });

  it("saves an edit with its description, keeping the form when it fails", async () => {
    const user = userEvent.setup();
    const patches = route("patch", "/api/commons/wiki/biopsy-routine", (_, count) => (count === 1 ? HttpResponse.json({}, { status: 500 }) : HttpResponse.json({ data: article() })));
    renderWithProviders(page, { initialRoute: "/?article=biopsy-routine" });
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Tags")).toHaveValue("protocol");
    await user.type(screen.getByLabelText("Text"), " done");
    await user.type(screen.getByLabelText("What changed"), " Added the end ");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The article was not saved. Try again.");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(patches[1].body).toEqual({ title: "Biopsy routine", body: "# Steps done", tags: ["protocol"], edit_summary: "Added the end" });
  });

  it("shows an earlier version, and returns to the list after a delete", async () => {
    const user = userEvent.setup();
    route("get", "/api/commons/wiki/biopsy-routine/revisions", () => HttpResponse.json({ data: [{ id: 8, article_id: 1, body: "Old steps", edited_by: 1, edit_summary: null, created_at: localIso(2026, 4, 1, 7, 45), editor: { id: 1, name: "Ada Quill" } }] }));
    const deletes = route("delete", "/api/commons/wiki/biopsy-routine", () => HttpResponse.json({ data: { deleted: true } }));
    renderWithProviders(page, { initialRoute: "/?article=biopsy-routine" });
    await user.click(await screen.findByRole("button", { name: "Versions" }));
    await user.click(await screen.findByRole("button", { name: /No description/ }));
    const version = within(screen.getByRole("dialog", { name: "Version of Apr 1, 2026, 7:45 AM" }));
    expect(version.getByText("Old steps")).toBeInTheDocument();
    await user.click(version.getByRole("button", { name: "Close" }));
    await user.click(within(screen.getByRole("dialog", { name: "Versions" })).getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("button", { name: "New article" })).toBeInTheDocument();
    expect(deletes).toHaveLength(1);
    expect(screen.getByLabelText("Address")).toHaveTextContent(/^\/$/);
  });

  it("explains an article that cannot be loaded and still leads back", async () => {
    const user = userEvent.setup();
    route("get", "/api/commons/wiki/gone", () => HttpResponse.json({ message: "Not found" }, { status: 404 }));
    renderWithProviders(page, { initialRoute: "/?article=gone" });
    expect(await screen.findByText("Unable to load this article.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "All articles" }));
    expect(await screen.findByRole("button", { name: /Biopsy routine/ })).toBeInTheDocument();
  });
});
