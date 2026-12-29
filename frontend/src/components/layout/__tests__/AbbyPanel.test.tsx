import { describe, it, expect, afterEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { axe } from "vitest-axe";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { createMockUser } from "@/test/factories";
import { useAuthStore } from "@/stores/authStore";
import { useAbbyStore } from "@/stores/abbyStore";
import { AbbyPanel } from "../AbbyPanel";

afterEach(() => {
  resetStores();
  server.resetHandlers();
});

describe("AbbyPanel persisted /abby/chat & degraded/retry UX", () => {
  it("posts to persisted /api/abby/chat, renders degraded status/disclaimer, and loads ApiResponse::success history", async () => {
    const chatPayloads: unknown[] = [];

    server.use(
      http.get("/api/abby/conversations", () =>
        HttpResponse.json({
          success: true,
          data: {
            data: [
              {
                id: 12,
                title: "Prior Case Review",
                page_context: "cases",
                created_at: new Date().toISOString(),
                messages_count: 2,
              },
            ],
          },
        }),
      ),
      http.get("/api/abby/conversations/12", () =>
        HttpResponse.json({
          success: true,
          data: {
            id: 12,
            title: "Prior Case Review",
            messages: [
              {
                id: 1,
                role: "user",
                content: "Previous clinical question",
                created_at: new Date().toISOString(),
              },
              {
                id: 2,
                role: "assistant",
                content: "Previous persisted answer",
                created_at: new Date().toISOString(),
              },
            ],
          },
        }),
      ),
      http.post("/api/abby/chat", async ({ request }) => {
        chatPayloads.push(await request.json());
        return HttpResponse.json({
          success: true,
          data: {
            ai_status: "degraded",
            evidence_grade: "C",
            disclaimer: "Fallback advisory response — verify against primary literature.",
            conversation_id: 12,
            reply: "Preliminary genomic guidance while primary model recovers.",
            suggestions: ["Check NCCN guidelines"],
          },
        });
      }),
    );

    useAuthStore.getState().setAuth("tok", createMockUser());
    useAbbyStore.getState().setPanelOpen(true);

    renderWithProviders(<AbbyPanel />);

    const textarea = screen.getByPlaceholderText(/ask abby/i);
    fireEvent.change(textarea, { target: { value: "Summarize BRAF options" } });
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() =>
      expect(
        screen.getByText(/Preliminary genomic guidance while primary model recovers/i),
      ).toBeInTheDocument(),
    );

    expect(chatPayloads).toHaveLength(1);
    expect(screen.getByText(/Degraded Advisory Response/i)).toBeInTheDocument();
    expect(screen.getByText(/Grade: C/i)).toBeInTheDocument();
    expect(screen.getByText(/Fallback advisory response/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();

    // Open conversation history and load persisted conversation
    fireEvent.click(screen.getByRole("button", { name: /conversation history/i }));
    await waitFor(() =>
      expect(screen.getByText("Prior Case Review")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByText("Prior Case Review"));
    await waitFor(() =>
      expect(screen.getByText("Previous persisted answer")).toBeInTheDocument(),
    );
  });

  it("shows explicit unavailable state and retry button on /api/abby/chat error", async () => {
    server.use(
      http.get("/api/abby/conversations", () =>
        HttpResponse.json({ success: true, data: [] }),
      ),
      http.post("/api/abby/chat", () =>
        HttpResponse.json({ message: "AI unavailable" }, { status: 503 }),
      ),
    );

    useAuthStore.getState().setAuth("tok", createMockUser());
    useAbbyStore.getState().setPanelOpen(true);

    renderWithProviders(<AbbyPanel />);

    const textarea = screen.getByPlaceholderText(/ask abby/i);
    fireEvent.change(textarea, { target: { value: "Check trials" } });
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() =>
      expect(screen.getByText(/AI Service Unavailable/i)).toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("passes axe in both chat and history views and supports Escape + conversation deletion", async () => {
    const deletedIds: string[] = [];
    let conversationsLoaded = false;

    server.use(
      http.get("/api/abby/conversations", () => {
        conversationsLoaded = true;
        return HttpResponse.json({
          success: true,
          data: [
            {
              id: 21,
              title: "Tumor Board Prep",
              page_context: "cases",
              created_at: new Date().toISOString(),
              messages_count: 3,
            },
          ],
        });
      }),
      http.delete("/api/abby/conversations/:id", ({ params }) => {
        deletedIds.push(String(params.id));
        return HttpResponse.json({ success: true });
      }),
    );

    useAuthStore.getState().setAuth("tok", createMockUser());
    useAbbyStore.getState().setPanelOpen(true);

    renderWithProviders(<AbbyPanel />);

    const dialog = screen.getByRole("dialog", { name: /abby ai/i });
    await waitFor(() => expect(conversationsLoaded).toBe(true));
    expect((await axe(dialog)).violations).toEqual([]);

    // Open conversation history overlay and verify zero nested-interactive axe violations
    fireEvent.click(screen.getByRole("button", { name: /conversation history/i }));
    await waitFor(() =>
      expect(screen.getByText("Tumor Board Prep")).toBeInTheDocument(),
    );
    expect((await axe(dialog)).violations).toEqual([]);

    // Delete conversation via non-nested sibling button
    fireEvent.click(
      screen.getByRole("button", { name: /delete conversation tumor board prep/i }),
    );
    await waitFor(() => expect(deletedIds).toEqual(["21"]));
    expect(screen.queryByText("Tumor Board Prep")).not.toBeInTheDocument();

    // First Escape closes history overlay, second Escape closes panel
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Conversation History")).not.toBeInTheDocument();
    expect(useAbbyStore.getState().panelOpen).toBe(true);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(useAbbyStore.getState().panelOpen).toBe(false);
  });
});
