import { useRef, useEffect, useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { X, Sparkles, Send, Trash2, Clock } from "lucide-react";
import { useAbbyStore } from "@/stores/abbyStore";
import { useAbbyContext } from "@/hooks/useAbbyContext";
import { useAuthStore } from "@/stores/authStore";
import apiClient from "@/lib/api-client";
import type { Message, ConversationSummary } from "@/stores/abbyStore";
import {
  CONTEXT_LABELS,
  CONTEXT_SUGGESTIONS,
  unwrapChatResponse,
  unwrapConversationDetail,
  unwrapConversationList,
} from "./abby/abbyPanel.utils";
import { AbbyHistoryOverlay } from "./abby/AbbyHistoryOverlay";
import { AbbyMessageList } from "./abby/AbbyMessageList";

export function AbbyPanel() {
  const {
    panelOpen,
    setPanelOpen,
    messages,
    addMessage,
    clearMessages,
    pageContext,
    isStreaming,
    setIsStreaming,
    streamingContent,
    setStreamingContent,
    conversationId,
    setConversationId,
    conversationList,
    setConversationList,
  } = useAbbyStore();
  const { pageName } = useAbbyContext();
  const user = useAuthStore((s) => s.user);
  const [input, setInput] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const fetchConversations = useCallback(async () => {
    if (!user) return;
    try {
      setHistoryError(null);
      const { data } = await apiClient.get<unknown>("/abby/conversations?per_page=20");
      setConversationList(unwrapConversationList(data));
    } catch {
      setHistoryError("Unable to load conversation history.");
    }
  }, [user, setConversationList]);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [messages, streamingContent]);

  // Manage focus when panel opens and restore when it closes
  useEffect(() => {
    if (!panelOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => textareaRef.current?.focus(), 50);
    return () => {
      window.clearTimeout(timer);
      previousFocusRef.current?.focus?.();
    };
  }, [panelOpen]);

  // Escape to close
  useEffect(() => {
    if (!panelOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (historyOpen) {
          setHistoryOpen(false);
        } else {
          setPanelOpen(false);
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [panelOpen, historyOpen, setPanelOpen]);

  // Auto-resize textarea
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = Math.min(textarea.scrollHeight, 120) + "px";
  }, [input]);

  // Fetch conversation list when panel opens
  useEffect(() => {
    if (!panelOpen || !user) return;
    void fetchConversations();
  }, [panelOpen, user, fetchConversations]);

  const loadConversation = useCallback(
    async (conv: ConversationSummary) => {
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const { data } = await apiClient.get<unknown>(`/abby/conversations/${conv.id}`);
        const detail = unwrapConversationDetail(data);
        const loaded: Message[] = detail.messages.map((m) => ({
          id: String(m.id),
          role: m.role,
          content: m.content,
          timestamp: new Date(m.created_at),
          aiStatus: m.metadata?.ai_status,
          evidenceGrade: m.metadata?.evidence_grade,
          disclaimer: m.metadata?.disclaimer,
          suggestions: m.metadata?.suggestions,
        }));
        useAbbyStore.setState({ messages: loaded });
        setConversationId(detail.id ?? conv.id);
        setHistoryOpen(false);
      } catch {
        setHistoryError("Failed to load conversation.");
      } finally {
        setHistoryLoading(false);
      }
    },
    [setConversationId],
  );

  const deleteConversation = useCallback(
    async (convId: number) => {
      try {
        await apiClient.delete(`/abby/conversations/${convId}`);
        setConversationList(conversationList.filter((c) => c.id !== convId));
        if (conversationId === convId) {
          clearMessages();
        }
      } catch {
        setHistoryError("Failed to delete conversation.");
      }
    },
    [conversationList, conversationId, setConversationList, clearMessages],
  );

  const sendMessage = useCallback(
    async (text?: string) => {
      const msgText = (text ?? input).trim();
      if (!msgText || isStreaming) return;

      const userMsg: Message = {
        id: crypto.randomUUID(),
        role: "user",
        content: msgText,
        timestamp: new Date(),
      };
      addMessage(userMsg);
      if (text === undefined) {
        setInput("");
      }
      setIsStreaming(true);
      setStreamingContent("");

      const currentConversationId = useAbbyStore.getState().conversationId;
      const isFirstMessage = !currentConversationId;
      const autoTitle = isFirstMessage ? msgText.slice(0, 50) : undefined;

      try {
        const res = await apiClient.post<unknown>("/abby/chat", {
          message: msgText,
          page_context: pageContext,
          ...(currentConversationId ? { conversation_id: currentConversationId } : {}),
          ...(autoTitle ? { title: autoTitle } : {}),
        });

        const payload = unwrapChatResponse(res.data);

        if (payload.conversation_id && payload.conversation_id !== currentConversationId) {
          setConversationId(payload.conversation_id);
          void fetchConversations();
        }

        const replyText =
          payload.reply ??
          payload.message ??
          "I received your message but couldn't generate a response.";

        addMessage({
          id:
            payload.message_id != null
              ? String(payload.message_id)
              : crypto.randomUUID(),
          role: "assistant",
          content: replyText,
          timestamp: new Date(),
          suggestions: payload.suggestions,
          aiStatus: payload.ai_status ?? "ok",
          evidenceGrade: payload.evidence_grade ?? null,
          disclaimer: payload.disclaimer ?? null,
          retryText: payload.ai_status === "degraded" ? msgText : undefined,
        });
      } catch {
        addMessage({
          id: crypto.randomUUID(),
          role: "assistant",
          content:
            "Abby AI is currently unavailable. Please verify the AI service status or try again.",
          timestamp: new Date(),
          aiStatus: "unavailable",
          retryText: msgText,
        });
      } finally {
        setIsStreaming(false);
        setStreamingContent("");
      }
    },
    [
      input,
      isStreaming,
      pageContext,
      addMessage,
      setIsStreaming,
      setStreamingContent,
      setConversationId,
      fetchConversations,
    ],
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const contextLabel = CONTEXT_LABELS[pageContext] ?? pageName;
  const suggestions = CONTEXT_SUGGESTIONS[pageContext] ?? CONTEXT_SUGGESTIONS.general;
  const showInitialSuggestions = messages.length <= 1;
  const lastAssistantMsg = [...messages]
    .reverse()
    .find((m) => m.role === "assistant" && m.suggestions?.length);

  if (!panelOpen) return null;

  return createPortal(
    <>
      <div className="drawer-backdrop" onClick={() => setPanelOpen(false)} />
      <div
        className="drawer drawer-lg"
        role="dialog"
        aria-modal="true"
        aria-labelledby="abby-panel-title"
      >
        {/* Header */}
        <div className="ai-panel-header">
          <Sparkles size={18} style={{ color: "var(--accent)" }} aria-hidden="true" />
          <div style={{ flex: 1 }}>
            <h2 id="abby-panel-title" className="text-panel-title inline">
              Abby AI
            </h2>
            <span
              style={{
                marginLeft: 8,
                fontSize: "var(--text-xs)",
                color: "var(--text-muted)",
                background: "var(--surface-overlay)",
                padding: "2px 8px",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--border-default)",
              }}
            >
              {contextLabel}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-sm"
            onClick={() => setHistoryOpen(!historyOpen)}
            aria-label="Conversation history"
            aria-expanded={historyOpen}
            title="Conversation history"
          >
            <Clock size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-sm"
            onClick={() => {
              clearMessages();
              setHistoryOpen(false);
            }}
            aria-label="New chat"
            title="New chat"
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="modal-close"
            onClick={() => setPanelOpen(false)}
            aria-label="Close AI panel"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Advisory RUO notice */}
        <div
          role="note"
          className="border-b border-[var(--border-default)] bg-[var(--surface-base)] px-4 py-2 text-xs text-[var(--text-muted)]"
        >
          Advisory AI assistant (Research Use Only) — verify clinical guidance against primary sources.
        </div>

        {/* History Overlay */}
        {historyOpen && (
          <AbbyHistoryOverlay
            conversations={conversationList}
            activeConversationId={conversationId}
            loading={historyLoading}
            error={historyError}
            onBack={() => setHistoryOpen(false)}
            onSelect={(conv) => void loadConversation(conv)}
            onDelete={(convId) => void deleteConversation(convId)}
          />
        )}

        {/* Messages */}
        <AbbyMessageList
          bodyRef={bodyRef}
          messages={messages}
          isStreaming={isStreaming}
          suggestions={suggestions}
          showInitialSuggestions={showInitialSuggestions}
          lastAssistantSuggestions={lastAssistantMsg?.suggestions}
          onSendSuggestion={(prompt) => void sendMessage(prompt)}
        />

        {/* Input */}
        <div className="ai-panel-footer">
          <div className="ai-input">
            <textarea
              ref={textareaRef}
              aria-label={`Ask Abby about ${contextLabel.toLowerCase()}`}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Ask Abby about ${contextLabel.toLowerCase()}...`}
              rows={1}
            />
            <button
              type="button"
              className="ai-send-btn"
              onClick={() => void sendMessage()}
              disabled={!input.trim() || isStreaming}
              aria-label="Send message"
            >
              <Send size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
