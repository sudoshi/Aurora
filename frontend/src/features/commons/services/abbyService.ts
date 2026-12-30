import apiClient from "@/lib/api-client";
import type {
  AbbyQueryRequest,
  AbbyQueryResponse,
  AbbyFeedbackRequest,
} from "../types/abby";

export async function queryAbby(
  request: AbbyQueryRequest
): Promise<AbbyQueryResponse> {
  const { data } = await apiClient.post<
    | {
        data?: {
          message_id?: number | string | null;
          reply?: string;
          message?: string;
          suggestions?: string[];
          conversation_id?: number | null;
          ai_status?: "ok" | "degraded";
          evidence_grade?: string | null;
          disclaimer?: string | null;
        };
        message_id?: number | string | null;
        reply?: string;
        message?: string;
        suggestions?: string[];
        conversation_id?: number | null;
        ai_status?: "ok" | "degraded";
        evidence_grade?: string | null;
        disclaimer?: string | null;
      }
  >(
    "/abby/chat",
    {
      message: request.query,
      page_context: request.page_context ?? "commons_ask_abby",
      page_data: {
        channel_id: request.channel_id,
        channel_name: request.channel_name,
        object_type: request.object_type,
        object_id: request.object_id,
        parent_message_id: request.parent_message_id,
      },
      ...(request.conversation_id ? { conversation_id: request.conversation_id } : {}),
    }
  );

  const payload =
    data?.data && typeof data.data === "object" ? data.data : data;

  return {
    message_id:
      payload?.message_id != null ? String(payload.message_id) : undefined,
    content: payload?.reply ?? payload?.message ?? "",
    suggestions: payload?.suggestions ?? [],
    conversation_id:
      typeof payload?.conversation_id === "number"
        ? payload.conversation_id
        : undefined,
    ai_status: payload?.ai_status,
    evidence_grade: payload?.evidence_grade ?? null,
    disclaimer: payload?.disclaimer ?? null,
  };
}

export async function submitFeedback(
  feedback: AbbyFeedbackRequest
): Promise<void> {
  await apiClient.post("/commons/abby/feedback", feedback);
}
