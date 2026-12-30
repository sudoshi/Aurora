import { AbbyAvatar } from "@/components/ui/AbbyAvatar";
import { useEffect, useRef } from "react";
import type { Message } from "@/stores/abbyStore";
import { AbbyReply } from "./AbbyReply";

interface AbbyMessageListProps {
  messages: Message[];
  isStreaming: boolean;
  /** Offered before the first question. */
  starters: string[];
  onSend: (prompt: string) => void;
}

export function AbbyMessageList({ messages, isStreaming, starters, onSend }: AbbyMessageListProps) {
  const body = useRef<HTMLDivElement>(null);
  const last = messages[messages.length - 1];
  const suggestions = messages.length <= 1 ? starters : last?.role === "assistant" ? (last.suggestions ?? []) : [];

  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [messages, isStreaming]);

  return (
    <div className="ai-panel-body" ref={body} role="log" aria-live="polite" aria-label="Abby conversation messages" tabIndex={0}>
      {messages.map((message) =>
        message.role === "user"
          ? <div key={message.id} className="ai-bubble-user">{message.content}</div>
          : (
            <AbbyReply
              key={message.id}
              messageId={message.id}
              content={message.content}
              aiStatus={message.aiStatus}
              evidenceGrade={message.evidenceGrade}
              disclaimer={message.disclaimer}
              retryDisabled={isStreaming}
              onRetry={message.retryText ? () => onSend(message.retryText ?? "") : undefined}
            />
          ),
      )}
      {isStreaming && <div className="abby-turn"><AbbyAvatar size={30} className="is-thinking" /><p role="status" className="ai-bubble-model section-note">Abby is thinking</p></div>}
      {!isStreaming && suggestions.length > 0 && (
        <div className="ai-suggestions" aria-label="Suggested questions" role="group">
          {suggestions.map((suggestion) => <button key={suggestion} type="button" className="filter-chip" onClick={() => onSend(suggestion)}>{suggestion}</button>)}
        </div>
      )}
    </div>
  );
}
