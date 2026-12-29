import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { createMockUser } from "@/test/factories";
import { useAuthStore } from "@/stores/authStore";
import apiClient from "@/lib/api-client";
import { AttachmentDisplay } from "../components/chat/AttachmentDisplay";
import { MessageItem } from "../components/chat/MessageItem";
import { MessageList } from "../components/chat/MessageList";
import { ThreadView } from "../components/chat/ThreadView";
import { CommonsLayout } from "../components/CommonsLayout";
import type { Attachment, Message } from "../types";

afterEach(() => {
  resetStores();
  vi.restoreAllMocks();
});

describe("AttachmentDisplay authenticated blob loading", () => {
  it("fetches image thumbnail and file download via authenticated /api/commons/attachments/:id/download", async () => {
    const requestedUrls: string[] = [];
    server.use(
      http.get("/api/commons/attachments/:id/download", ({ request }) => {
        requestedUrls.push(new URL(request.url).pathname);
        return new HttpResponse(new Uint8Array([137, 80, 78, 71]), {
          headers: { "Content-Type": "image/png" },
        });
      }),
    );

    const createObjectUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:mock-object-url");
    const revokeObjectUrlSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const attachments: Attachment[] = [
      {
        id: 11,
        original_name: "scan.png",
        mime_type: "image/png",
        size_bytes: 2048,
        stored_path: "private/scan.png",
      } as Attachment,
      {
        id: 12,
        original_name: "report.pdf",
        mime_type: "application/pdf",
        size_bytes: 4096,
        stored_path: "private/report.pdf",
      } as Attachment,
    ];

    const { unmount } = renderWithProviders(
      <AttachmentDisplay attachments={attachments} />,
    );

    // Image thumbnail loads via authenticated API blob instead of public /storage/
    await waitFor(() => {
      const img = screen.getByRole("img", { name: "scan.png" });
      expect(img).toHaveAttribute("src", "blob:mock-object-url");
    });
    expect(requestedUrls).toContain("/api/commons/attachments/11/download");

    // Clicking non-image file fetches authenticated blob and triggers download
    fireEvent.click(screen.getByRole("button", { name: /report\.pdf/i }));
    await waitFor(() => {
      expect(requestedUrls).toContain("/api/commons/attachments/12/download");
      expect(anchorClickSpy).toHaveBeenCalled();
    });

    unmount();
    expect(createObjectUrlSpy).toHaveBeenCalled();
    expect(revokeObjectUrlSpy).toHaveBeenCalled();
  });
});

describe("MessageItem live WS defensive rendering", () => {
  it("renders message body when deleted_at is undefined on fresh broadcast payloads", () => {
    const freshBroadcastMessage = {
      id: 77,
      channel_id: 1,
      user_id: 5,
      user: { id: 5, name: "Dr. Chen" },
      parent_id: null,
      body: "Live WebSocket message content",
      created_at: new Date().toISOString(),
      // deleted_at intentionally omitted (undefined) as on fresh Eloquent objects
    } as unknown as Message;

    renderWithProviders(
      <MessageItem
        message={freshBroadcastMessage}
        slug="general"
        currentUserId={9}
      />,
    );

    expect(screen.getByText("Live WebSocket message content")).toBeInTheDocument();
    expect(screen.queryByText("[message deleted]")).not.toBeInTheDocument();
  });
});

describe("ThreadView load-more pagination & attachments", () => {
  it("loads latest replies, prepends older pages via ?before_id=N in chronological order, and renders attachments", async () => {
    const requestedBeforeIds: Array<string | null> = [];
    server.use(
      http.get("/api/commons/channels/general/messages/10/replies", ({ request }) => {
        const beforeId = new URL(request.url).searchParams.get("before_id");
        requestedBeforeIds.push(beforeId);

        if (beforeId === "201") {
          return HttpResponse.json({
            data: [
              {
                id: 101,
                channel_id: 1,
                user_id: 2,
                user: { id: 2, name: "Dr. Older" },
                parent_id: 10,
                depth: 1,
                body: "First historical reply",
                is_edited: false,
                deleted_at: null,
                created_at: "2026-06-20T09:00:00Z",
                attachments: [
                  {
                    id: 55,
                    original_name: "older-notes.pdf",
                    mime_type: "application/pdf",
                    size_bytes: 1024,
                    stored_path: "private/older-notes.pdf",
                  },
                ],
              },
            ],
            meta: { has_more: false, next_before_id: null },
          });
        }

        return HttpResponse.json({
          data: [
            {
              id: 201,
              channel_id: 1,
              user_id: 3,
              user: { id: 3, name: "Dr. Recent" },
              parent_id: 10,
              depth: 1,
              body: "Latest reply body",
              is_edited: false,
              deleted_at: null,
              created_at: "2026-06-20T10:00:00Z",
            },
          ],
          meta: { has_more: true, next_before_id: 201 },
        });
      }),
    );

    const parent = {
      id: 10,
      channel_id: 1,
      user_id: 1,
      parent_id: null,
      body: "Parent thread message",
      created_at: "2026-06-20T08:00:00Z",
    } as unknown as Message;

    renderWithProviders(
      <ThreadView parentMessage={parent} slug="general" currentUserId={1} />,
    );

    expect(await screen.findByText("Latest reply body")).toBeInTheDocument();
    const loadOlderBtn = screen.getByRole("button", { name: /load older replies/i });
    fireEvent.click(loadOlderBtn);

    expect(await screen.findByText("First historical reply")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /older-notes\.pdf/i })).toBeInTheDocument();
    expect(requestedBeforeIds).toEqual([null, "201"]);

    // Older reply is prepended chronologically before latest reply
    const olderNode = screen.getByText("First historical reply");
    const latestNode = screen.getByText("Latest reply body");
    expect(
      olderNode.compareDocumentPosition(latestNode) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Load older button disappears once has_more is false
    expect(
      screen.queryByRole("button", { name: /load older replies/i }),
    ).not.toBeInTheDocument();
  });
});

describe("MessageList empty scrollable-region accessibility", () => {
  it("keeps empty message viewport keyboard-focusable with an accessible region label", () => {
    renderWithProviders(
      <MessageList
        messages={[]}
        isLoading={false}
        slug="general"
        currentUserId={1}
      />,
    );

    const viewport = screen.getByRole("region", { name: "Messages in #general" });
    expect(viewport).toHaveAttribute("tabindex", "0");
    expect(screen.getByText("No messages yet")).toBeInTheDocument();
  });
});

describe("CommonsLayout attachment upload failure and retry without duplicate post", () => {
  it("keeps failed upload visible to sender and retries against the existing message without posting a duplicate message", async () => {
    let messagePostCount = 0;
    let uploadAttempts = 0;
    const uploadedMessageIds: string[] = [];

    useAuthStore.getState().setAuth("tok", createMockUser({ id: 1, name: "Dr. Sender" }));

    const origPost = apiClient.post.bind(apiClient);
    vi.spyOn(apiClient, "post").mockImplementation((url, data, config) => {
      if (url === "/commons/channels/general/attachments") {
        uploadAttempts += 1;
        const form = data as FormData;
        uploadedMessageIds.push(String(form.get("message_id")));
        if (uploadAttempts === 1) {
          return Promise.reject({
            response: {
              status: 500,
              data: { message: "Storage temporarily unavailable" },
            },
          });
        }
        return Promise.resolve({
          data: {
            data: {
              id: 90,
              original_name: "lab-summary.pdf",
              mime_type: "application/pdf",
              size_bytes: 128,
              stored_path: "private/lab-summary.pdf",
            },
          },
        });
      }
      return origPost(url, data, config);
    });

    server.use(
      http.get("/api/commons/channels", () =>
        HttpResponse.json({
          data: [
            { id: 1, slug: "general", name: "general", description: null, type: "topic", visibility: "public", is_archived: false, members_count: 1, unread_count: 0 },
          ],
        }),
      ),
      http.get("/api/commons/channels/unread", () =>
        HttpResponse.json({ data: {} }),
      ),
      http.get("/api/commons/dm", () =>
        HttpResponse.json({ data: [] }),
      ),
      http.get("/api/commons/channels/general", () =>
        HttpResponse.json({
          data: { id: 1, slug: "general", name: "general", description: null, type: "topic", visibility: "public", is_archived: false, members_count: 1, unread_count: 0 },
        }),
      ),
      http.get("/api/commons/channels/general/messages", () =>
        HttpResponse.json({ data: [] }),
      ),
      http.get("/api/commons/channels/general/members", () =>
        HttpResponse.json({
          data: [{ id: 1, channel_id: 1, user_id: 1, role: "owner", user: { id: 1, name: "Dr. Sender", email: "sender@example.com" } }],
        }),
      ),
      http.get("/api/commons/channels/general/activities", () =>
        HttpResponse.json({ data: [] }),
      ),
      http.post("/api/commons/channels/general/read", () =>
        HttpResponse.json({ success: true }),
      ),
      http.post("/api/commons/channels/general/messages", () => {
        messagePostCount += 1;
        return HttpResponse.json(
          {
            data: {
              id: 501,
              channel_id: 1,
              user_id: 1,
              user: { id: 1, name: "Dr. Sender" },
              parent_id: null,
              body: "Sharing lab summary",
              created_at: "2026-12-29T12:00:00Z",
              deleted_at: null,
              is_edited: false,
            },
          },
          { status: 201 },
        );
      }),
    );

    renderWithProviders(
      <Routes>
        <Route path="/commons/:slug" element={<CommonsLayout />} />
      </Routes>,
      { initialRoute: "/commons/general" },
    );

    const textarea = await screen.findByRole("textbox", { name: "Message #general" });
    const fileInput = screen.getByLabelText("Attach files");
    const file = new File(["pdf-bytes"], "lab-summary.pdf", { type: "application/pdf" });

    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.change(textarea, { target: { value: "Sharing lab summary" } });
    fireEvent.click(screen.getByRole("button", { name: /^send$/i }));

    // Upload failure stays visible to sender
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /upload failed for lab-summary\.pdf/i,
    );
    expect(messagePostCount).toBe(1);
    expect(uploadAttempts).toBe(1);

    // Retry uploads to existing message 501 without posting a duplicate message
    fireEvent.click(screen.getByRole("button", { name: "Retry upload lab-summary.pdf" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Uploaded lab-summary.pdf.");

    expect(messagePostCount).toBe(1);
    expect(uploadAttempts).toBe(2);
    expect(uploadedMessageIds).toEqual(["501", "501"]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
