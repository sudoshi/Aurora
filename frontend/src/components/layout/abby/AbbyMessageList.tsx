import { type RefObject } from "react";
import { AlertTriangle, ChevronRight, Loader2, RotateCcw } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import type { Message } from "@/stores/abbyStore";

interface AbbyMessageListProps {
  bodyRef: RefObject<HTMLDivElement | null>;
  messages: Message[];
  isStreaming: boolean;
  suggestions: string[];
  showInitialSuggestions: boolean;
  lastAssistantSuggestions?: string[];
  onSendSuggestion: (prompt: string) => void;
}

export function AbbyMessageList({
  bodyRef,
  messages,
  isStreaming,
  suggestions,
  showInitialSuggestions,
  lastAssistantSuggestions,
  onSendSuggestion,
}: AbbyMessageListProps) {
  return (
    <div
      className="ai-panel-body"
      ref={bodyRef}
      role="log"
      aria-live="polite"
      aria-label="Abby conversation messages"
    >
      {messages.map((msg) => (
        <div
          key={msg.id}
          className={msg.role === "user" ? "ai-bubble-user" : "ai-bubble-model"}
        >
          {msg.role === "assistant" &&
            (msg.aiStatus === "degraded" || msg.aiStatus === "unavailable") && (
              <div
                role={msg.aiStatus === "unavailable" ? "alert" : "status"}
                className={`mb-2 flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium ${
                  msg.aiStatus === "unavailable"
                    ? "border border-[var(--critical-border)] bg-[var(--critical-bg)] text-[var(--critical-light)]"
                    : "border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-light)]"
                }`}
              >
                <AlertTriangle size={12} className="shrink-0" aria-hidden="true" />
                <span>
                  {msg.aiStatus === "unavailable"
                    ? "AI Service Unavailable"
                    : "Degraded Advisory Response"}
                </span>
                {msg.evidenceGrade && (
                  <span className="ml-auto font-mono text-[11px] opacity-90">
                    Grade: {msg.evidenceGrade}
                  </span>
                )}
              </div>
            )}

          {msg.role === "assistant" && msg.aiStatus === "ok" && msg.evidenceGrade && (
            <div className="mb-1.5 inline-flex items-center rounded bg-[var(--surface-accent)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
              Evidence grade: {msg.evidenceGrade}
            </div>
          )}

          {msg.role === "assistant" ? (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeSanitize]}
            >
              {msg.content}
            </ReactMarkdown>
          ) : (
            msg.content
          )}

          {msg.role === "assistant" && msg.disclaimer && (
            <p className="mt-2 border-t border-[var(--border-default)] pt-1.5 text-xs text-[var(--text-muted)]">
              {msg.disclaimer}
            </p>
          )}

          {msg.role === "assistant" && msg.retryText && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => onSendSuggestion(msg.retryText!)}
                disabled={isStreaming}
                className="btn btn-secondary btn-sm inline-flex items-center gap-1.5 text-xs"
              >
                <RotateCcw size={12} aria-hidden="true" />
                Retry
              </button>
            </div>
          )}
        </div>
      ))}

      {/* Loading indicator */}
      {isStreaming && (
        <div
          role="status"
          className="ai-bubble-model flex items-center gap-2 text-xs text-[var(--text-muted)]"
        >
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          <span>Abby is thinking...</span>
        </div>
      )}

      {/* Suggestion chips from last response */}
      {!isStreaming && lastAssistantSuggestions && lastAssistantSuggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {lastAssistantSuggestions.map((s) => (
            <button
              type="button"
              key={s}
              onClick={() => onSendSuggestion(s)}
              className="rounded-md border border-[var(--border-default)] bg-[var(--surface-overlay)] px-2.5 py-1 text-xs text-[var(--text-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Initial suggestions based on page context */}
      {showInitialSuggestions && (
        <div className="flex flex-col gap-1.5 pt-2">
          <span className="text-xs uppercase tracking-wider text-[var(--text-ghost)]">
            Suggested prompts
          </span>
          {suggestions.map((s) => (
            <button
              type="button"
              key={s}
              onClick={() => onSendSuggestion(s)}
              className="flex items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--surface-overlay)] px-3 py-2 text-left text-sm text-[var(--text-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              <ChevronRight size={12} className="shrink-0" aria-hidden="true" />
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
