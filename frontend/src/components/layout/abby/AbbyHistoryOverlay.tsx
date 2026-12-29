import { ChevronLeft, Loader2, MessageSquare, X } from "lucide-react";
import type { ConversationSummary } from "@/stores/abbyStore";
import { formatRelativeTime } from "./abbyPanel.utils";

interface AbbyHistoryOverlayProps {
  conversations: ConversationSummary[];
  activeConversationId: number | null;
  loading: boolean;
  error: string | null;
  onBack: () => void;
  onSelect: (conv: ConversationSummary) => void;
  onDelete: (convId: number) => void;
}

export function AbbyHistoryOverlay({
  conversations,
  activeConversationId,
  loading,
  error,
  onBack,
  onSelect,
  onDelete,
}: AbbyHistoryOverlayProps) {
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        bottom: 0,
        width: "100%",
        zIndex: 10,
        display: "flex",
        flexDirection: "column",
        background: "var(--surface-base)",
      }}
    >
      <div className="flex items-center gap-2 border-b border-[var(--border-default)] px-4 py-3 shrink-0">
        <button
          type="button"
          className="btn btn-ghost btn-icon btn-sm"
          onClick={onBack}
          aria-label="Back to chat"
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Conversation History
        </h3>
      </div>

      <div className="flex-1 overflow-y-auto py-2">
        {error && (
          <div
            role="alert"
            className="mx-4 mb-2 rounded-md border border-[var(--critical-border)] bg-[var(--critical-bg)] px-3 py-2 text-xs text-[var(--critical-light)]"
          >
            {error}
          </div>
        )}
        {conversations.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">
            No past conversations
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-default)]">
            {conversations.map((conv) => (
              <li
                key={conv.id}
                className={`flex items-center gap-1 px-3 py-1 transition-colors hover:bg-[var(--surface-overlay)] ${
                  activeConversationId === conv.id ? "bg-[var(--surface-overlay)]" : "bg-transparent"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(conv)}
                  className="flex flex-1 min-w-0 items-center gap-2.5 px-1 py-1.5 text-left"
                >
                  <MessageSquare
                    size={14}
                    aria-hidden="true"
                    className="shrink-0 text-[var(--text-muted)]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="truncate text-sm text-[var(--text-primary)]">
                      {conv.title || "Untitled"}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {formatRelativeTime(conv.created_at)}
                      {conv.messages_count > 0 && ` · ${conv.messages_count} msgs`}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-sm shrink-0"
                  onClick={() => onDelete(conv.id)}
                  aria-label={`Delete conversation ${conv.title || "Untitled"}`}
                  title="Delete conversation"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {loading && (
          <div className="p-4 text-center" role="status" aria-label="Loading conversation">
            <Loader2 size={16} className="mx-auto animate-spin text-[var(--text-muted)]" aria-hidden="true" />
          </div>
        )}
      </div>
    </div>
  );
}
