import { useState, type ChangeEvent, type FormEvent } from "react";
import { Paperclip } from "lucide-react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDateTime } from "@/lib/dates";
import { useAttachToDiscussion, useCaseDiscussions, useCreateDiscussion } from "../hooks/useCases";
import type { CaseDiscussion } from "../types/case";
import { DiscussionFiles } from "./DiscussionFiles";

const ACCEPTED = "image/jpeg,image/png,image/gif,image/webp,.pdf,.csv,.json,.txt,.xlsx,.docx";
const MAX_FILE_BYTES = 10 * 1024 * 1024;

function Composer({ caseId, parentId, label, submit, onDone }: { caseId: number; parentId?: number; label: string; submit: string; onDone?: () => void }) {
  const [content, setContent] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [tooLarge, setTooLarge] = useState<string[]>([]);
  /** Set when the comment was posted but a file was refused, so trying again sends only the file. */
  const [postedId, setPostedId] = useState<number | null>(null);
  const create = useCreateDiscussion();
  const attach = useAttachToDiscussion(caseId);
  const refused = attach.data ?? [];
  const pending = create.isPending || attach.isPending;
  const id = `composer-${parentId ?? "new"}`;
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (postedId !== null) sendFiles(postedId);
    else if (content.trim()) create.mutate({ caseId, content: content.trim(), parentId }, { onSuccess: (posted) => { if (files.length > 0) sendFiles(posted.id); else finish(); } });
  };
  function finish() {
    setContent("");
    setFiles([]);
    setPostedId(null);
    onDone?.();
  }
  function sendFiles(discussionId: number) {
    setPostedId(discussionId);
    attach.mutate({ discussionId, files }, { onSuccess: (left) => { if (left.length === 0) finish(); else setFiles(left.map(({ file }) => file)); } });
  }
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const chosen = [...(event.target.files ?? [])];
    setFiles((current) => [...current, ...chosen.filter((file) => file.size <= MAX_FILE_BYTES)]);
    setTooLarge(chosen.filter((file) => file.size > MAX_FILE_BYTES).map((file) => file.name));
    event.target.value = "";
  }
  return (
    <form className="case-composer" onSubmit={send}>
      <label className="form-label" htmlFor={id}>{label}</label>
      <textarea id={id} className="form-input form-textarea" readOnly={postedId !== null} value={content} onChange={(e) => setContent(e.target.value)} />
      {create.isError && <p className="form-error" role="alert">{apiErrorMessage(create.error, "Unable to post. Please try again.")}</p>}
      {files.length > 0 && (
        <ul className="chips" aria-label="Files to attach" style={{ marginTop: 8 }}>
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="meta-line"><Paperclip size={13} aria-hidden="true" />{file.name}
              <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${file.name}`} disabled={pending} onClick={() => setFiles(files.filter((_, i) => i !== index))}>Remove</button></li>
          ))}
        </ul>
      )}
      {tooLarge.length > 0 && <p className="form-error" role="alert">{tooLarge.join(", ")}: over the 10 MB limit.</p>}
      {postedId !== null && refused.length > 0 && !attach.isPending && (
        <div className="form-error" role="alert">
          <p>Your comment is posted, but these files were not attached.</p>
          {refused.map(({ file, error }, index) => <p key={`${file.name}-${index}`}>{file.name}: {apiErrorMessage(error, "try again.")}</p>)}
        </div>
      )}
      <div className="case-composer-actions">
        {postedId === null && (
          <label className="btn btn-ghost btn-sm" style={{ marginRight: "auto" }}><Paperclip size={14} aria-hidden="true" />Attach files
            <input type="file" className="sr-only" multiple accept={ACCEPTED} onChange={choose} />
          </label>
        )}
        {postedId !== null && <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={finish}>Leave them out</button>}
        {onDone && postedId === null && <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>Cancel</button>}
        <button type="submit" className="btn btn-primary btn-sm" disabled={!content.trim() || pending || (postedId !== null && files.length === 0)}>{pending ? "Posting" : postedId !== null ? "Attach again" : submit}</button>
      </div>
    </form>
  );
}

function Message({ message, caseId, isReply = false }: { message: CaseDiscussion; caseId: number; isReply?: boolean }) {
  const [replying, setReplying] = useState(false);
  const replies = message.replies ?? [];
  return (
    <li>
      <div className="case-message-head"><strong>{message.user?.name ?? "Former member"}</strong><time dateTime={message.created_at}>{formatDateTime(message.created_at)}</time></div>
      <p className="case-message-body">{message.content}</p>
      <DiscussionFiles files={message.attachments} />
      {!isReply && !replying && <button type="button" className="link section-note" onClick={() => setReplying(true)}>Reply</button>}
      {replies.length > 0 && <ul className="case-thread">{replies.map((reply) => <Message key={reply.id} message={reply} caseId={caseId} isReply />)}</ul>}
      {replying && <div style={{ marginTop: 12 }}><Composer caseId={caseId} parentId={message.id} label={`Reply to ${message.user?.name ?? "this message"}`} submit="Post reply" onDone={() => setReplying(false)} /></div>}
    </li>
  );
}

export function CaseDiscussionThread({ caseId }: { caseId: number }) {
  const discussions = useCaseDiscussions(caseId);
  const threads = (discussions.data ?? []).filter((d) => d.parent_id === null);
  return (
    <section className="stack" aria-label="Discussion">
      {discussions.isLoading && <div className="skeleton" style={{ height: 120 }} />}
      {discussions.isError && <QueryErrorState message="Unable to load the discussion. Please try again." onRetry={() => discussions.refetch()} isRetrying={discussions.isFetching} />}
      {discussions.data && threads.length === 0 && <p className="section-note">No one has commented yet. Start with what the board needs to know.</p>}
      {threads.length > 0 && <ul className="case-thread">{threads.map((message) => <Message key={message.id} message={message} caseId={caseId} />)}</ul>}
      <Composer caseId={caseId} label="Add to the discussion" submit="Post comment" />
    </section>
  );
}
