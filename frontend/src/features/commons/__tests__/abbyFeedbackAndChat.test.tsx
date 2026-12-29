import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import apiClient from "@/lib/api-client";
import { queryAbby, submitFeedback } from "../services/abbyService";
import AbbyFeedback from "../components/abby/AbbyFeedback";

vi.mock("@/lib/api-client", () => ({
  default: {
    post: vi.fn(),
    get: vi.fn(),
  },
}));

describe("Abby persisted chat & feedback contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("posts to /abby/chat without client history or user_profile and stringifies numeric message_id", async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({
      data: {
        data: {
          message_id: 9012,
          conversation_id: 44,
          reply: "Persisted response",
          suggestions: ["Follow up"],
          ai_status: "ok",
          evidence_grade: "B",
          disclaimer: "RUO clinical decision support",
        },
      },
    });

    const result = await queryAbby({
      query: "Summarize patient labs",
      channel_id: "3",
      channel_name: "general",
      conversation_id: 44,
      user_name: "Dr. Chen",
    });

    expect(apiClient.post).toHaveBeenCalledWith(
      "/abby/chat",
      expect.objectContaining({
        message: "Summarize patient labs",
        page_context: "commons_ask_abby",
        conversation_id: 44,
      }),
    );
    const sentBody = vi.mocked(apiClient.post).mock.calls[0]?.[1] as Record<
      string,
      unknown
    >;
    expect(sentBody).not.toHaveProperty("history");
    expect(sentBody).not.toHaveProperty("user_profile");

    expect(result.message_id).toBe("9012");
    expect(result.conversation_id).toBe(44);
    expect(result.ai_status).toBe("ok");
    expect(result.evidence_grade).toBe("B");
  });

  it("submits feedback to /commons/abby/feedback without double /api prefix", async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { data: { ok: true } } });

    await submitFeedback({ message_id: "9012", rating: "helpful" });

    expect(apiClient.post).toHaveBeenCalledWith("/commons/abby/feedback", {
      message_id: "9012",
      rating: "helpful",
    });
  });

  it("shows error alert and does NOT claim thank-you when feedback submission fails", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error("422"));

    render(<AbbyFeedback messageId="9012" onSubmit={onSubmit} />);

    await user.click(screen.getByRole("button", { name: /^helpful$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /failed to save feedback/i,
      );
    });
    expect(
      screen.queryByText(/thank you for your feedback/i),
    ).not.toBeInTheDocument();
  });

  it("marks feedback submitted only after onSubmit resolves", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValueOnce(undefined);

    render(<AbbyFeedback messageId="9012" onSubmit={onSubmit} />);

    await user.click(screen.getByRole("button", { name: /^helpful$/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/thank you for your feedback/i),
      ).toBeInTheDocument();
    });
    expect(onSubmit).toHaveBeenCalledWith({
      message_id: "9012",
      rating: "helpful",
    });
  });
});
