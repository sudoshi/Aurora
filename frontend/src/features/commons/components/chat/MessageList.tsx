import { useCallback, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import type { Message } from "../../types";
import { dayLabel, isSameDay } from "../../utils/time";
import { MessageItem } from "./MessageItem";
import { TypingIndicator } from "./TypingIndicator";

interface MessageListProps {
  messages: Message[];
  isLoading: boolean;
  slug: string;
  currentUserId: number;
  isAdmin?: boolean;
  isTyping?: boolean;
  lastReadAt?: string | null;
}

/** How close to the end the reader must be for a new message to scroll the list. */
const NEAR_END_PX = 100;

export function MessageList({ messages, isLoading, slug, currentUserId, isAdmin = false, isTyping = false, lastReadAt }: MessageListProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const previousCount = useRef(messages.length);
  const nodes = useRef<Map<number, HTMLDivElement>>(new Map());
  const [params, setParams] = useSearchParams();
  const highlightId = Number(params.get("highlight")) || null;

  const track = useCallback((id: number) => (node: HTMLDivElement | null) => {
    if (node) nodes.current.set(id, node);
    else nodes.current.delete(id);
  }, []);

  useEffect(() => {
    const box = viewport.current;
    if (box && messages.length > previousCount.current && box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_END_PX) {
      box.scrollTop = box.scrollHeight;
    }
    previousCount.current = messages.length;
  }, [messages.length]);

  useEffect(() => {
    if (!isLoading && viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [isLoading, slug]);

  useEffect(() => {
    const node = highlightId && !isLoading ? nodes.current.get(highlightId) : undefined;
    if (!node) return;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    node.classList.add("msg-highlight");
    const timer = setTimeout(() => {
      node.classList.remove("msg-highlight");
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.delete("highlight");
        return next;
      }, { replace: true });
    }, 2000);
    return () => clearTimeout(timer);
  }, [highlightId, isLoading, messages.length, setParams]);

  // The API sends newest first.
  const ordered = useMemo(() => [...messages].reverse(), [messages]);
  const firstUnread = useMemo(() => {
    if (!lastReadAt) return -1;
    const read = new Date(lastReadAt).getTime();
    return ordered.findIndex((message) => message.user?.id !== currentUserId && new Date(message.created_at).getTime() > read);
  }, [ordered, lastReadAt, currentUserId]);

  return (
    <div ref={viewport} tabIndex={0} role="region" aria-label={`Messages in #${slug}`} aria-busy={isLoading} className="commons-scroll">
      {isLoading && (
        <div style={{ padding: 18 }}>
          {[62, 40, 74, 51].map((width) => <div key={width} className="skeleton skeleton-text" style={{ width: `${width}%`, marginBottom: 18 }} />)}
        </div>
      )}
      {!isLoading && ordered.length === 0 && (
        <div className="commons-view">
          <div className="empty-state">
            <p className="empty-title">No messages yet</p>
            <p className="empty-message">Write the first one below. You can mention people with @, attach files, and link a case or patient. Type @Abby and a question to bring the assistant in.</p>
          </div>
        </div>
      )}
      {!isLoading && ordered.length > 0 && (
        <div style={{ paddingBlock: 10 }}>
          {ordered.map((message, index) => (
            <div key={message.id} ref={track(message.id)}>
              {(index === 0 || !isSameDay(ordered[index - 1].created_at, message.created_at)) && <div className="msg-day">{dayLabel(message.created_at)}</div>}
              {firstUnread === index && index > 0 && <div className="msg-day is-new">New messages</div>}
              <MessageItem message={message} slug={slug} currentUserId={currentUserId} isAdmin={isAdmin} />
            </div>
          ))}
        </div>
      )}
      <TypingIndicator isTyping={isTyping} />
    </div>
  );
}
