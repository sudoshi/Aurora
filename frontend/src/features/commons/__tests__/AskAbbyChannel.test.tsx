import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, localIso, ok, route } from "@/test/api";
import { channel } from "@/test/commons";
import { createMockUser } from "@/test/factories";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAbbyStore } from "@/stores/abbyStore";
import { useAuthStore } from "@/stores/authStore";
import AbbyMentionHandler, { dispatchAbbyMentionEvent } from "../components/abby/AbbyMentionHandler";
import AskAbbyChannel from "../components/abby/AskAbbyChannel";

const past = { id: 7, title: "Dose question", page_context: "general", created_at: localIso(2026, 5, 5), updated_at: localIso(2026, 5, 5), messages_count: 2 };

describe("Ask Abby page", () => {
  beforeEach(() => {
    useAuthStore.setState({ user: createMockUser() });
    useAbbyStore.getState().clearMessages();
    route("get", "/api/abby/conversations", () => ok({ data: [past], current_page: 1, last_page: 1, per_page: 20, total: 1 }));
  });
  afterEach(() => resetStores());

  it("starts a titled conversation and continues it with the next question", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/abby/chat", (_, count) => ok({ reply: `Answer ${count}`, conversation_id: 31, message_id: 100 + count, ai_status: "ok", suggestions: ["And then?"] }));
    renderWithProviders(<AskAbbyChannel />);
    await user.click(screen.getByRole("button", { name: "Explain RECIST 1.1 response categories" }));
    expect(await screen.findByText("Answer 1")).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "And then?" }));
    expect(await screen.findByText("Answer 2")).toBeInTheDocument();
    expect(posts.map(({ body }) => body)).toEqual([
      { message: "Explain RECIST 1.1 response categories", page_context: "commons_ask_abby", title: "Explain RECIST 1.1 response categories" },
      { message: "And then?", page_context: "commons_ask_abby", conversation_id: 31 },
    ]);
  });

  it("opens, titles and deletes a past conversation", async () => {
    const user = userEvent.setup();
    route("get", "/api/abby/conversations/7", () => ok({ ...past, messages: [{ id: 1, role: "user", content: "How much?", created_at: past.created_at, metadata: null }, { id: 2, role: "assistant", content: "It depends.", created_at: past.created_at, metadata: { ai_status: "ok" } }] }));
    const titles = route("post", "/api/abby/conversations/7/title", () => ok(past));
    route("delete", "/api/abby/conversations/7", (_, count) => (count === 1 ? fail(500) : ok(null)));
    renderWithProviders(<AskAbbyChannel />);
    const side = within(screen.getByRole("complementary", { name: "Past conversations" }));
    await user.click(await side.findByRole("button", { name: /Dose question.*2 messages/ }));
    expect(await screen.findByText("It depends.")).toBeInTheDocument();
    await user.click(side.getByRole("button", { name: "Title Dose question after its first question" }));
    await waitFor(() => expect(titles).toHaveLength(1));
    await user.click(side.getByRole("button", { name: "Delete conversation Dose question" }));
    expect(await side.findByRole("alert")).toHaveTextContent("The conversation could not be deleted.");
    await user.click(side.getByRole("button", { name: "Delete conversation Dose question" }));
    await waitFor(() => expect(screen.queryByText("It depends.")).not.toBeInTheDocument());
    expect(useAbbyStore.getState().conversationId).toBeNull();
  });
  it("does not put a late answer into a conversation started meanwhile", async () => {
    const user = userEvent.setup();
    let release = () => undefined as void;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    route("post", "/api/abby/chat", async () => { await wait; return ok({ reply: "Late answer", conversation_id: 31, message_id: 101, ai_status: "ok" }); });
    renderWithProviders(<AskAbbyChannel />);
    await user.type(screen.getByLabelText("Ask Abby a clinical question"), "First{Enter}");
    await user.click(screen.getByRole("button", { name: "New chat" }));
    await act(async () => { release(); await new Promise((resolve) => setTimeout(resolve, 50)); });
    expect(screen.queryByText("Late answer")).not.toBeInTheDocument();
    expect(useAbbyStore.getState().conversationId).toBeNull();
  });
});

describe("Abby in a channel", () => {
  afterEach(() => resetStores());

  it("answers only messages that ask Abby something, and lets the reader retry and dismiss", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/abby/chat", (_, count) => (count === 1 ? fail(503) : ok({ reply: "Stage II", conversation_id: 1, message_id: 9, ai_status: "ok" })));
    renderWithProviders(<AbbyMentionHandler channelId="1" channelName={channel().name} />);
    act(() => { dispatchAbbyMentionEvent("Thanks @abby"); dispatchAbbyMentionEvent("No question here"); });
    expect(screen.queryByRole("region", { name: "Answer from Abby" })).not.toBeInTheDocument();
    act(() => dispatchAbbyMentionEvent("Hi @Abby what stage\nis this?"));
    const answer = within(await screen.findByRole("region", { name: "Answer from Abby" }));
    expect(await answer.findByText(/Your question did not reach the assistant/)).toBeInTheDocument();
    await user.click(answer.getByRole("button", { name: /retry|try again/i }));
    expect(await answer.findByText("Stage II")).toBeInTheDocument();
    expect(posts.map(({ body }) => (body as { message: string }).message)).toEqual(["what stage\nis this?", "what stage\nis this?"]);
    fireEvent.click(answer.getByRole("button", { name: "Dismiss answer" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Answer from Abby" })).not.toBeInTheDocument());
  });
});
