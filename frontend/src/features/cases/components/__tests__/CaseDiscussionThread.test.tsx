import type { JsonBodyType } from "msw";
import { AxiosError, type AxiosResponse } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, localIso, ok, route } from "@/test/api";
import apiClient from "@/lib/api-client";
import { renderWithProviders, resetStores } from "@/test/utils";
import { CaseDiscussionThread } from "../CaseDiscussionThread";

const comment = (id: number, content: string, overrides: Record<string, JsonBodyType> = {}): Record<string, JsonBodyType> => ({ id, case_id: 4, user_id: 1, parent_id: null, content, created_at: localIso(2026, 3, 4, 8, 5), user: { id: 1, name: "Mara Quill" }, attachments: [], replies: [], ...overrides });

describe("CaseDiscussionThread", () => {
  afterEach(() => { resetStores(); vi.restoreAllMocks(); });

  it("posts a reply under its comment and keeps the text when posting fails", async () => {
    const user = userEvent.setup();
    let threads = [comment(1, "Margins are close.", { attachments: [{ id: 1, filename: "path.pdf" }] }), comment(2, "Agreed.", { user: null })];
    route("get", "/api/cases/4/discussions", () => ok(threads));
    const posts = route("post", "/api/cases/4/discussions", (_, count) => {
      if (count === 1) return fail(422, "Parent discussion not found in this case");
      const reply = comment(3, "Re-excise?", { parent_id: 1 });
      threads = [{ ...threads[0], replies: [reply] }, threads[1]];
      return ok(reply, 201);
    });
    renderWithProviders(<CaseDiscussionThread caseId={4} />);
    const first = within((await screen.findByText("Margins are close.")).closest("li") as HTMLElement);
    expect(first.getByText("Mar 4, 2026, 8:05 AM")).toBeInTheDocument();
    expect(first.getByText("path.pdf")).toBeInTheDocument();
    expect(screen.getByText("Former member")).toBeInTheDocument();
    await user.click(first.getByRole("button", { name: "Reply" }));
    const post = first.getByRole("button", { name: "Post reply" });
    await user.type(first.getByLabelText("Reply to Mara Quill"), "   ");
    expect(post).toBeDisabled();
    await user.type(first.getByLabelText("Reply to Mara Quill"), "Re-excise? ");
    await user.click(post);
    expect(await first.findByRole("alert")).toHaveTextContent("Parent discussion not found in this case");
    await user.click(post);
    await waitFor(() => expect(first.queryByLabelText("Reply to Mara Quill")).not.toBeInTheDocument());
    // A reply cannot be replied to, so only the comment offers it.
    expect(within((await first.findByText("Re-excise?")).closest("li") as HTMLElement).queryByRole("button", { name: "Reply" })).not.toBeInTheDocument();
    expect(posts[1].body).toMatchObject({ content: "Re-excise?", parent_id: 1 });
  });

  it("invites the first comment and empties the field once it is posted", async () => {
    const user = userEvent.setup();
    let threads: Record<string, JsonBodyType>[] = [];
    route("get", "/api/cases/4/discussions", (_, count) => (count === 1 ? fail(500) : ok(threads)));
    route("post", "/api/cases/4/discussions", ({ body }) => { threads = [comment(1, (body as { content: string }).content)]; return ok(threads[0], 201); });
    renderWithProviders(<CaseDiscussionThread caseId={4} />);
    await user.click(await screen.findByRole("button", { name: /retry|try again/i }));
    expect(await screen.findByText(/No one has commented yet/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Add to the discussion"), "Need MRI");
    await user.click(screen.getByRole("button", { name: "Post comment" }));
    expect(await screen.findByText("Need MRI", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByLabelText("Add to the discussion")).toHaveValue("");
  });

  it("keeps a posted comment when a file is refused, and sends only the file again", async () => {
    const user = userEvent.setup({ applyAccept: false });
    route("get", "/api/cases/4/discussions", () => ok([]));
    const posts = route("post", "/api/cases/4/discussions", () => ok(comment(12, "See file"), 201));
    // jsdom cannot send a File over the mocked network, so only the uploads are answered here.
    const uploads: string[] = [];
    const post = apiClient.post.bind(apiClient);
    vi.spyOn(apiClient, "post").mockImplementation((url: string, body?: unknown, config?: object) => {
      if (!url.startsWith("/discussions/12/attachments")) return post(url, body, config);
      uploads.push(((body as FormData).get("file") as File).name);
      return uploads.length === 2 ? Promise.reject(new AxiosError("refused", "422", undefined, undefined, { status: 422, data: { message: "File type not allowed." } } as AxiosResponse)) : Promise.resolve({ data: {} });
    });
    renderWithProviders(<CaseDiscussionThread caseId={4} />);
    await user.type(await screen.findByLabelText("Add to the discussion"), "See file");
    const big = new File(["x"], "big.pdf");
    Object.defineProperty(big, "size", { value: 11 * 1024 * 1024 });
    await user.upload(screen.getByLabelText("Attach files"), [new File(["a"], "scan.pdf"), new File(["b"], "notes.html"), big]);
    expect(screen.getByRole("alert")).toHaveTextContent("big.pdf: over the 10 MB limit.");
    await user.click(screen.getByRole("button", { name: "Post comment" }));
    expect(await screen.findByText("notes.html: File type not allowed.")).toBeInTheDocument();
    expect(screen.getByText(/Your comment is posted/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove scan.pdf" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Attach again" }));
    await waitFor(() => expect(screen.getByLabelText("Add to the discussion")).toHaveValue(""));
    expect(posts).toHaveLength(1);
    expect(uploads).toEqual(["scan.pdf", "notes.html", "notes.html"]);
  });

  it("downloads a file, and says so when it is gone", async () => {
    const user = userEvent.setup();
    route("get", "/api/cases/4/discussions", () => ok([comment(1, "Margins are close.", { attachments: [{ id: 6, filename: "path.pdf" }] })]));
    const downloads = route("get", "/api/discussion-attachments/6/download", () => fail(404));
    renderWithProviders(<CaseDiscussionThread caseId={4} />);
    await user.click(await screen.findByRole("button", { name: "Download path.pdf" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(downloads).toHaveLength(1);
  });
});
