import apiClient from "@/lib/api-client";
import type {
  AbbyQueryRequest,
  AbbyQueryResponse,
  AbbyFeedbackRequest,
  AbbyConversationSummary,
  AbbyConversationMessage,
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
    sources: [],
    object_references: [],
    collections_searched: [],
    retrieval_time_ms: 0,
    generation_time_ms: 0,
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

export async function listAbbyConversations(): Promise<AbbyConversationSummary[]> {
  const { data } = await apiClient.get<{
    data?: AbbyConversationSummary[] | { data?: AbbyConversationSummary[] };
  }>("/abby/conversations?per_page=20");

  if (Array.isArray(data?.data)) return data.data;
  if (data?.data && typeof data.data === "object" && Array.isArray(data.data.data)) {
    return data.data.data;
  }
  return [];
}

export async function fetchAbbyConversation(
  conversationId: number,
): Promise<{
  id: number;
  title: string | null;
  page_context: string;
  messages: AbbyConversationMessage[];
}> {
  const { data } = await apiClient.get<{
    data?: {
      id: number;
      title: string | null;
      page_context: string;
      messages: AbbyConversationMessage[];
    };
    id?: number;
    title?: string | null;
    page_context?: string;
    messages?: AbbyConversationMessage[];
  }>(`/abby/conversations/${conversationId}`);

  if (data?.data) return data.data;
  return {
    id: data.id ?? conversationId,
    title: data.title ?? null,
    page_context: data.page_context ?? "general",
    messages: data.messages ?? [],
  };
}
