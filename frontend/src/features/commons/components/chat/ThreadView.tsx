import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDateTime } from "@/lib/dates";
import { fetchReplies, useReplies, useSendMessage } from "../../api/messages";
import type { Message } from "../../types";
import { AttachmentDisplay } from "./AttachmentDisplay";
import { MessageBody } from "./MessageBody";
import { ReactionPills } from "./ReactionPills";

interface ThreadViewProps {
  parentMessage: Message;
  slug: string;
  onClose?: () => void;
}

function mergeById(...lists: Message[][]): Message[] {
  return [...new Map(lists.flat().map((message) => [message.id, message])).values()].sort((a, b) => a.id - b.id);
}

export function ThreadView({ parentMessage, slug, onClose }: ThreadViewProps) {
  const { data: latest, isLoading, isError } = useReplies(slug, parentMessage.id);
  const send = useSendMessage();
  const [body, setBody] = useState("");
  const [older, setOlder] = useState<Message[]>([]);
  const [cursor, setCursor] = useState<{ hasMore: boolean; beforeId: number | null } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);

  useEffect(() => {
    setOlder([]);
    setCursor(null);
    setOlderFailed(false);
  }, [slug, parentMessage.id]);

  const replies = useMemo(() => mergeById(older, latest?.data ?? []), [older, latest]);
  const hasMore = cursor?.hasMore ?? latest?.meta.has_more ?? false;
  const beforeId = cursor ? cursor.beforeId : (latest?.meta.next_before_id ?? null);

  async function loadOlder() {
    if (beforeId === null) return;
    setLoadingOlder(true);
    setOlderFailed(false);
    try {
      const page = await fetchReplies(slug, parentMessage.id, beforeId);
      setOlder((current) => mergeById(page.data, current));
      setCursor({ hasMore: page.meta.has_more, beforeId: page.meta.next_before_id });
    } catch {
      setOlderFailed(true);
    } finally {
      setLoadingOlder(false);
    }
  }

  function submit() {
    const trimmed = body.trim();
    if (trimmed) send.mutate({ slug, body: trimmed, parentId: parentMessage.id }, { onSuccess: () => setBody("") });
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <section className="thread" aria-label="Thread">
      <div className="toolbar section-note">
        <span>{isLoading ? "Loading replies" : `${replies.length}${hasMore ? "+" : ""} ${replies.length === 1 && !hasMore ? "reply" : "replies"}`}</span>
        {hasMore && beforeId !== null && (
          <button type="button" className="link" disabled={loadingOlder} onClick={() => void loadOlder()}>{loadingOlder ? "Loading" : "Load older replies"}</button>
        )}
        {onClose && <button type="button" className="link toolbar-end" onClick={onClose}>Close thread</button>}
      </div>
      {isError && <p role="alert" className="form-error">The replies could not be loaded.</p>}
      {olderFailed && <p role="alert" className="form-error">The older replies could not be loaded. Try again.</p>}
      {replies.map((reply) => (
        <article key={reply.id} className={reply.depth === 2 ? "reply is-nested" : "reply"}>
          {reply.deleted_at != null ? <p className="msg-gone">[message deleted]</p> : (
            <>
              <div className="msg-by">
                <strong>{reply.user?.name ?? "Former user"}</strong>
                <span>{formatDateTime(reply.created_at)}</span>
                {reply.is_edited && <span>edited</span>}
              </div>
              <MessageBody body={reply.body} />
              {reply.attachments && <AttachmentDisplay attachments={reply.attachments} />}
              {reply.reactions && <ReactionPills messageId={reply.id} reactions={reply.reactions} />}
            </>
          )}
        </article>
      ))}
      <div className="toolbar" style={{ flexWrap: "nowrap", alignItems: "flex-end", marginTop: 6 }}>
        <textarea aria-label="Reply to thread" className="form-input" style={{ flex: 1, resize: "none" }} rows={1} placeholder="Reply" value={body} onChange={(event) => setBody(event.target.value)} onKeyDown={onKeyDown} />
        <Button aria-label="Send reply" disabled={send.isPending || !body.trim()} onClick={submit}>Reply</Button>
      </div>
      {send.isError && <p role="alert" className="form-error">{apiErrorMessage(send.error, "The reply was not sent. Try again.")}</p>}
    </section>
  );
}
