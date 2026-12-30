import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";
import type { Channel, ChannelMember } from "../types";
import { useAddMember, useMarkRead, useMessages, useSendMessage } from "../api";
import { useMessageUploads } from "../hooks/useMessageUploads";
import { useTypingIndicator } from "../hooks/useTypingIndicator";
import AbbyMentionHandler from "./abby/AbbyMentionHandler";
import { MessageComposer, type MessageReference } from "./chat/MessageComposer";
import { MessageList } from "./chat/MessageList";

interface ChannelChatProps {
  slug: string;
  channel?: Channel;
  members: ChannelMember[];
  currentMember?: ChannelMember;
  currentUserId: number;
}

export function ChannelChat({ slug, channel, members, currentMember, currentUserId }: ChannelChatProps) {
  const { data: messages = [], isLoading, isError } = useMessages(slug);
  const send = useSendMessage();
  const join = useAddMember();
  const { mutate: markRead } = useMarkRead();
  const { isTyping, sendTypingWhisper } = useTypingIndicator(channel?.id);
  const uploads = useMessageUploads(slug);
  // The divider belongs where reading stopped before this visit marked the channel read.
  const [lastRead, setLastRead] = useState<string | null>(null);
  const memberId = currentMember?.id;
  const lastReadAt = currentMember?.last_read_at ?? null;

  useEffect(() => {
    if (memberId !== undefined) setLastRead(lastReadAt);
    // Only when the member opens the channel, not when marking it read changes the date.
  }, [slug, memberId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Read again whenever a message or a reply arrives while the channel is open.
  const newest = messages[0]?.id ?? 0;
  const replyCount = messages.reduce((sum, message) => sum + (message.reply_count ?? 0), 0);
  useEffect(() => {
    if (memberId !== undefined && !isLoading) markRead(slug);
  }, [slug, memberId, isLoading, newest, replyCount, markRead]);

  function handleSend(body: string, references?: MessageReference[], files?: File[]) {
    uploads.clearStatus();
    send.mutate({ slug, body, references }, { onSuccess: (message) => files?.length && uploads.start(slug, message.id, files) });
  }

  return (
    <>
      {isError ? <p role="alert" className="notice notice-critical" style={{ margin: 18 }}>The messages could not be loaded. The channel may be private or archived.</p>
        : <MessageList messages={messages} isLoading={isLoading} slug={slug} currentUserId={currentUserId} isAdmin={currentMember !== undefined && currentMember.role !== "member"} isTyping={isTyping} lastReadAt={lastRead} />}
      <div className="commons-foot">
        {channel && <AbbyMentionHandler channelId={String(channel.id)} channelName={channel.name} />}
        {send.isError && <p role="alert" className="notice notice-critical">{apiErrorMessage(send.error, "Unable to send message right now. Please try again.")}</p>}
        {uploads.status && (
          <div role="status" className="notice toolbar">
            <span>{uploads.status}</span>
            <button type="button" className="btn btn-ghost btn-icon btn-sm toolbar-end" aria-label="Dismiss upload status" onClick={uploads.clearStatus}><X size={14} aria-hidden="true" /></button>
          </div>
        )}
        {uploads.failed.length > 0 && (
          <div role="alert" className="notice notice-critical">
            {uploads.failed.map((item) => (
              <div key={item.key} className="toolbar">
                <span>{item.error}</span>
                <span className="toolbar toolbar-end">
                  <Button size="sm" disabled={item.retrying} aria-label={`Retry upload ${item.file.name}`} onClick={() => uploads.retry(item)}>{item.retrying ? "Retrying" : "Retry upload"}</Button>
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" disabled={item.retrying} aria-label={`Dismiss failed upload ${item.file.name}`} onClick={() => uploads.dismiss(item.key)}><X size={14} aria-hidden="true" /></button>
                </span>
              </div>
            ))}
          </div>
        )}
        {channel && !currentMember && members.length > 0 && channel.visibility === "public" && (
          <div className="notice toolbar">
            <span>You are reading #{slug} without having joined. Join to see unread counts and choose notifications.</span>
            <Button size="sm" className="ml-auto" disabled={join.isPending} onClick={() => join.mutate({ slug })}>Join channel</Button>
          </div>
        )}
        {channel && <MessageComposer channelName={channel.slug} onSend={handleSend} disabled={send.isPending} onKeyDown={sendTypingWhisper} members={members} />}
      </div>
    </>
  );
}
