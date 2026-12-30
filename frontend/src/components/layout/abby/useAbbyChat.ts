import { useCallback, useEffect, useState } from "react";
import apiClient from "@/lib/api-client";
import { useAbbyStore, type ConversationSummary, type Message } from "@/stores/abbyStore";
import { useAuthStore } from "@/stores/authStore";
import { unwrapChatResponse, unwrapConversationDetail, unwrapConversationList, type ConversationDetailMessage } from "./abbyPanel.utils";

const WELCOME_ID = "welcome";
const TITLE_LENGTH = 50;

function toMessage(message: ConversationDetailMessage): Message {
  return {
    id: String(message.id),
    role: message.role,
    content: message.content,
    timestamp: new Date(message.created_at),
    aiStatus: message.metadata?.ai_status,
    evidenceGrade: message.metadata?.evidence_grade,
    disclaimer: message.metadata?.disclaimer,
    suggestions: message.metadata?.suggestions,
  };
}

/** The user's conversation with Abby. The dock and the Ask Abby page share it. */
export function useAbbyChat(active: boolean, pageContext: string) {
  const { messages, addMessage, clearMessages, isStreaming, setIsStreaming, conversationId, setConversationId, conversationList, setConversationList } = useAbbyStore();
  const signedIn = useAuthStore((state) => state.user !== null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const refreshHistory = useCallback(async () => {
    try {
      setHistoryError(null);
      const { data } = await apiClient.get<unknown>("/abby/conversations?per_page=20");
      setConversationList(unwrapConversationList(data));
    } catch {
      setHistoryError("Unable to load conversation history.");
    }
  }, [setConversationList]);

  const load = useCallback(async (id: number): Promise<boolean> => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const { data } = await apiClient.get<unknown>(`/abby/conversations/${id}`);
      const detail = unwrapConversationDetail(data);
      useAbbyStore.setState({ messages: detail.messages.map(toMessage), conversationId: detail.id ?? id, isStreaming: false });
      return true;
    } catch {
      setHistoryError("The conversation could not be opened.");
      return false;
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!active || !signedIn) return;
    void refreshHistory();
    // Only the conversation id survives a page reload, so fetch its messages again.
    const state = useAbbyStore.getState();
    if (state.conversationId !== null && state.messages.every((message) => message.id === WELCOME_ID)) {
      void load(state.conversationId).then((found) => {
        if (found) return;
        state.setConversationId(null);
        setHistoryError(null);
      });
    }
  }, [active, signedIn, refreshHistory, load]);

  const remove = useCallback(async (id: number) => {
    try {
      await apiClient.delete(`/abby/conversations/${id}`);
      const state = useAbbyStore.getState();
      state.setConversationList(state.conversationList.filter((item) => item.id !== id));
      if (state.conversationId === id) state.clearMessages();
    } catch {
      setHistoryError("The conversation could not be deleted.");
    }
  }, []);

  /** Titles a conversation with its first question. */
  const retitle = useCallback(async (id: number) => {
    try {
      await apiClient.post(`/abby/conversations/${id}/title`);
      await refreshHistory();
    } catch {
      setHistoryError("The title could not be changed.");
    }
  }, [refreshHistory]);

  const send = useCallback(async (text: string) => {
    const message = text.trim();
    if (!message || useAbbyStore.getState().isStreaming) return;
    const questionId = crypto.randomUUID();
    // The user may open another conversation before the answer arrives.
    const stillOpen = () => useAbbyStore.getState().messages.some((item) => item.id === questionId);
    addMessage({ id: questionId, role: "user", content: message, timestamp: new Date() });
    setIsStreaming(true);
    const current = useAbbyStore.getState().conversationId;
    try {
      const response = await apiClient.post<unknown>("/abby/chat", {
        message,
        page_context: pageContext,
        ...(current ? { conversation_id: current } : { title: message.slice(0, TITLE_LENGTH) }),
      });
      if (!stillOpen()) {
        void refreshHistory();
        return;
      }
      const payload = unwrapChatResponse(response.data);
      if (payload.conversation_id && payload.conversation_id !== current) {
        setConversationId(payload.conversation_id);
        void refreshHistory();
      }
      addMessage({
        id: payload.message_id != null ? String(payload.message_id) : crypto.randomUUID(),
        role: "assistant",
        content: payload.reply ?? payload.message ?? "Abby returned an empty answer.",
        timestamp: new Date(),
        suggestions: payload.suggestions,
        aiStatus: payload.ai_status ?? "ok",
        evidenceGrade: payload.evidence_grade ?? null,
        disclaimer: payload.disclaimer ?? null,
        retryText: payload.ai_status === "degraded" ? message : undefined,
      });
    } catch {
      if (!stillOpen()) return;
      addMessage({
        id: crypto.randomUUID(),
        role: "assistant",
        content: "Your question did not reach the assistant. Try again in a moment.",
        timestamp: new Date(),
        aiStatus: "unavailable",
        retryText: message,
      });
    } finally {
      if (stillOpen()) setIsStreaming(false);
    }
  }, [addMessage, pageContext, refreshHistory, setConversationId, setIsStreaming]);

  return {
    messages, isStreaming, conversationId, send, startNew: clearMessages,
    history: { items: conversationList as ConversationSummary[], loading: historyLoading, error: historyError, load, remove, retitle },
  };
}

export type AbbyHistory = ReturnType<typeof useAbbyChat>["history"];
