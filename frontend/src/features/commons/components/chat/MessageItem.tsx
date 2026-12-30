import { useState } from "react";
import { MessageSquareReply } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { toast } from "@/components/ui/Toast";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDateTime } from "@/lib/dates";
import type { Message } from "../../types";
import { usePinMessage, useToggleReaction } from "../../api";
import { clockTime } from "../../utils/time";
import { Initials } from "../Initials";
import { AttachmentDisplay } from "./AttachmentDisplay";
import { DeleteConfirmation } from "./DeleteConfirmation";
import { EditMessageInline } from "./EditMessageInline";
import { EmojiPicker } from "./EmojiPicker";
import { MessageActionMenu } from "./MessageActionMenu";
import { MessageBody } from "./MessageBody";
import { ObjectReferenceCard } from "./ObjectReferenceCard";
import { ReactionPills } from "./ReactionPills";
import { RequestReviewModal } from "./RequestReviewModal";
import { ThreadView } from "./ThreadView";

interface MessageItemProps {
  message: Message;
  slug: string;
  currentUserId: number;
  isAdmin?: boolean;
}

export function MessageItem({ message, slug, currentUserId, isAdmin = false }: MessageItemProps) {
  const [dialog, setDialog] = useState<"delete" | "review" | null>(null);
  const [editing, setEditing] = useState(false);
  const [showThread, setShowThread] = useState(false);
  const react = useToggleReaction();
  const pin = usePinMessage();

  const author = message.user?.name ?? "Former user";
  const isAuthor = message.user?.id === currentUserId;
  const isDeleted = message.deleted_at != null;
  const replies = message.reply_count ?? 0;

  function pinMessage() {
    pin.mutate({ slug, messageId: message.id }, {
      onSuccess: () => toast.success("Pinned to the channel"),
      onError: (error) => toast.error(apiErrorMessage(error, "The message could not be pinned.")),
    });
  }

  return (
    <>
      <article className="msg" aria-label={`Message from ${author}`}>
        <Initials name={author} />
        <div className="msg-main">
          <div className="msg-by">
            <strong>{author}</strong>
            <span title={formatDateTime(message.created_at)}>{clockTime(message.created_at)}</span>
            {message.is_edited && !isDeleted && <span>edited</span>}
            {!isDeleted && message.review_status === "requested" && <Badge>Review requested</Badge>}
          </div>
          {isDeleted ? <p className="msg-gone">[message deleted]</p>
            : editing ? <EditMessageInline messageId={message.id} originalBody={message.body} slug={slug} onClose={() => setEditing(false)} />
            : (
              <>
                <MessageBody body={message.body} />
                {message.attachments && <AttachmentDisplay attachments={message.attachments} />}
                {message.object_references && message.object_references.length > 0 && (
                  <div className="msg-extras">{message.object_references.map((ref) => <ObjectReferenceCard key={ref.id} reference={ref} />)}</div>
                )}
                {message.reactions && <ReactionPills messageId={message.id} reactions={message.reactions} />}
              </>
            )}
          {replies > 0 && !showThread && (
            <button type="button" className="link" style={{ marginTop: 4, fontSize: "var(--text-sm)" }} onClick={() => setShowThread(true)}>
              {replies} {replies === 1 ? "reply" : "replies"}
            </button>
          )}
        </div>
        {!isDeleted && !editing && (
          <div className="msg-tools">
            <EmojiPicker onSelect={(emoji) => react.mutate({ messageId: message.id, emoji })} />
            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Reply in thread" title="Reply in thread" aria-expanded={showThread} onClick={() => setShowThread(!showThread)}>
              <MessageSquareReply size={16} aria-hidden="true" />
            </button>
            <MessageActionMenu canEdit={isAuthor} canDelete={isAuthor || isAdmin} onEdit={() => setEditing(true)} onDelete={() => setDialog("delete")} onPin={pinMessage} onRequestReview={() => setDialog("review")} />
          </div>
        )}
      </article>
      {showThread && <ThreadView parentMessage={message} slug={slug} onClose={() => setShowThread(false)} />}
      {dialog === "delete" && <DeleteConfirmation messageId={message.id} onCancel={() => setDialog(null)} onDeleted={() => setDialog(null)} />}
      {dialog === "review" && <RequestReviewModal slug={slug} messageId={message.id} currentUserId={currentUserId} onClose={() => setDialog(null)} />}
    </>
  );
}
