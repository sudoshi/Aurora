import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { Loader2, Send } from "lucide-react";
import { fetchReplies, useReplies, useSendMessage } from "../../api/messages";
import type { Message } from "../../types";
import { AttachmentDisplay } from "./AttachmentDisplay";
import { ReactionPills } from "./ReactionPills";

interface ThreadViewProps {
  parentMessage: Message;
  slug: string;
  currentUserId: number;
}

export function ThreadView({ parentMessage, slug, currentUserId }: ThreadViewProps) {
  void currentUserId;
  const { data: latestPage, isLoading } = useReplies(slug, parentMessage.id);
  const sendMessage = useSendMessage();
  const [replyBody, setReplyBody] = useState("");
  const [olderReplies, setOlderReplies] = useState<Message[]>([]);
  const [olderCursor, setOlderCursor] = useState<{
    hasMore: boolean;
    nextBeforeId: number | null;
  } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  // Reset pagination state when switching threads or channels
  useEffect(() => {
    setOlderReplies([]);
    setOlderCursor(null);
    setOlderError(null);
    setLoadingOlder(false);
  }, [slug, parentMessage.id]);

  const replies = useMemo(() => {
    const byId = new Map<number, Message>();
    for (const r of olderReplies) {
      byId.set(r.id, r);
    }
    for (const r of latestPage?.data ?? []) {
      byId.set(r.id, r);
    }
    return Array.from(byId.values()).sort((a, b) => a.id - b.id);
  }, [olderReplies, latestPage]);

  const hasMore = olderCursor
    ? olderCursor.hasMore
    : (latestPage?.meta.has_more ?? false);
  const nextBeforeId = olderCursor
    ? olderCursor.nextBeforeId
    : (latestPage?.meta.next_before_id ?? null);

  async function handleLoadOlder() {
    if (!hasMore || nextBeforeId == null || loadingOlder) return;
    setLoadingOlder(true);
    setOlderError(null);
    try {
      const page = await fetchReplies(slug, parentMessage.id, nextBeforeId);
      setOlderReplies((prev) => {
        const byId = new Map<number, Message>();
        for (const r of page.data) {
          byId.set(r.id, r);
        }
        for (const r of prev) {
          byId.set(r.id, r);
        }
        return Array.from(byId.values()).sort((a, b) => a.id - b.id);
      });
      setOlderCursor({
        hasMore: page.meta.has_more,
        nextBeforeId: page.meta.next_before_id,
      });
    } catch {
      setOlderError("Unable to load older replies. Please try again.");
    } finally {
      setLoadingOlder(false);
    }
  }

  function handleSendReply() {
    const trimmed = replyBody.trim();
    if (!trimmed) return;
    setSendError(null);
    sendMessage.mutate(
      { slug, body: trimmed, parentId: parentMessage.id },
      {
        onSuccess: () => setReplyBody(""),
        onError: () => setSendError("Failed to send reply. Please try again."),
      },
    );
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendReply();
    }
  }

  return (
    <div className="ml-[58px] mr-4 mb-3 rounded-md border border-border bg-card/50 overflow-hidden">
      <div className="flex items-center gap-1.5 px-3 py-2 border-b border-border text-[11px] text-muted-foreground">
        <span>Thread</span>
        <span className="opacity-50">·</span>
        <span>
          {isLoading
            ? "Loading..."
            : `${replies.length} ${replies.length === 1 ? "reply" : "replies"}${hasMore ? "+" : ""}`}
        </span>
      </div>

      {!isLoading && hasMore && nextBeforeId != null && (
        <div className="border-b border-border bg-muted/30 px-3 py-1.5">
          <button
            type="button"
            onClick={() => void handleLoadOlder()}
            disabled={loadingOlder}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline disabled:opacity-50"
          >
            {loadingOlder && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
            {loadingOlder ? "Loading older replies..." : "Load older replies"}
          </button>
        </div>
      )}

      {olderError && (
        <div
          role="alert"
          className="border-b border-border bg-[var(--critical-bg)] px-3 py-1.5 text-xs text-[var(--critical-light)]"
        >
          {olderError}
        </div>
      )}

      <div className="divide-y divide-border">
        {!isLoading &&
          replies.map((reply) => (
            <div
              key={reply.id}
              className="px-3 py-2"
              style={{ paddingLeft: reply.depth === 2 ? 36 : 12 }}
            >
              {reply.deleted_at != null ? (
                <p className="text-xs italic text-muted-foreground">
                  [message deleted]
                </p>
              ) : (
                <>
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      {reply.user?.name ?? "Unknown"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {new Date(reply.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    {reply.is_edited && (
                      <span className="text-xs text-muted-foreground">(edited)</span>
                    )}
                  </div>
                  <div className="prose prose-sm prose-invert max-w-none text-sm text-foreground">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      rehypePlugins={[rehypeSanitize]}
                    >
                      {reply.body}
                    </ReactMarkdown>
                  </div>
                  {reply.attachments && reply.attachments.length > 0 && (
                    <AttachmentDisplay attachments={reply.attachments} />
                  )}
                  {reply.reactions && (
                    <ReactionPills
                      messageId={reply.id}
                      reactions={reply.reactions}
                    />
                  )}
                </>
              )}
            </div>
          ))}
      </div>

      {sendError && (
        <div
          role="alert"
          className="border-t border-border bg-[var(--critical-bg)] px-3 py-1.5 text-xs text-[var(--critical-light)]"
        >
          {sendError}
        </div>
      )}

      {/* Compact reply composer */}
      <div className="flex gap-2 px-3 py-2 border-t border-border">
        <textarea
          aria-label="Reply to thread"
          value={replyBody}
          onChange={(e) => setReplyBody(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Reply..."
          rows={1}
          className="flex-1 resize-none rounded border border-border bg-muted px-2 py-1 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
        />
        <button
          type="button"
          aria-label="Send reply"
          onClick={handleSendReply}
          disabled={sendMessage.isPending || !replyBody.trim()}
          className="rounded bg-primary px-2 py-1 text-xs text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
