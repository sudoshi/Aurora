import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { Bold, Briefcase, Code, Italic, Paperclip, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { ChannelMember, ObjectSearchResult } from "../../types";
import { formatFileSize } from "../../utils/text";
import { Initials } from "../Initials";
import { dispatchAbbyMentionEvent } from "../abby/AbbyMentionHandler";
import { ReferencePicker } from "./ReferencePicker";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_HEIGHT_PX = 180;
const ACCEPTED = "image/jpeg,image/png,image/gif,image/webp,.pdf,.csv,.json,.txt,.xlsx,.docx";

export interface MessageReference { type: string; id: number; name: string }

interface MessageComposerProps {
  channelName: string;
  onSend: (body: string, references?: MessageReference[], files?: File[]) => void;
  disabled?: boolean;
  onKeyDown?: () => void;
  members?: ChannelMember[];
}

interface MentionState { query: string; start: number; index: number }

export function MessageComposer({ channelName, onSend, disabled, onKeyDown, members = [] }: MessageComposerProps) {
  const [body, setBody] = useState("");
  const [references, setReferences] = useState<ObjectSearchResult[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [mention, setMention] = useState<MentionState | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const candidates = mention
    ? members.filter((member) => member.user.name.toLowerCase().includes(mention.query.toLowerCase())).slice(0, 6)
    : [];
  const canSend = !disabled && (body.trim().length > 0 || files.length > 0);

  useEffect(() => {
    const node = textarea.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, MAX_HEIGHT_PX)}px`;
  }, [body]);

  function change(value: string) {
    setBody(value);
    const cursor = textarea.current?.selectionStart ?? value.length;
    const match = /(?:^|\s)@([\p{L}\p{M}\p{N}_'-]*)$/u.exec(value.slice(0, cursor));
    setMention(match ? { query: match[1], start: cursor - match[1].length - 1, index: 0 } : null);
  }

  function focusAt(position: number, end = position) {
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(position, end);
    });
  }

  function insertMention(member: ChannelMember) {
    if (!mention) return;
    const token = `@[${member.user_id}:${member.user.name}] `;
    setBody(body.slice(0, mention.start) + token + body.slice(mention.start + mention.query.length + 1));
    setMention(null);
    focusAt(mention.start + token.length);
  }

  function wrap(mark: string) {
    const node = textarea.current;
    if (!node) return;
    const { selectionStart: start, selectionEnd: end } = node;
    setBody(body.slice(0, start) + mark + body.slice(start, end) + mark + body.slice(end));
    focusAt(start + mark.length, end + mark.length);
  }

  function addReference(result: ObjectSearchResult) {
    setReferences((current) => (current.some((item) => item.type === result.type && item.id === result.id) ? current : [...current, result]));
    setPicking(false);
    textarea.current?.focus();
  }

  function chooseFiles(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? []);
    setFiles((current) => [...current, ...chosen.filter((file) => file.size <= MAX_FILE_BYTES)]);
    setRejected(chosen.filter((file) => file.size > MAX_FILE_BYTES).map((file) => file.name));
    event.target.value = "";
  }

  function submit() {
    if (!canSend) return;
    const trimmed = body.trim();
    onSend(
      trimmed || "(file attachment)",
      references.length > 0 ? references.map(({ type, id, name }) => ({ type, id, name })) : undefined,
      files.length > 0 ? files : undefined,
    );
    if (trimmed) dispatchAbbyMentionEvent(trimmed);
    setBody("");
    setReferences([]);
    setFiles([]);
    setRejected([]);
    setMention(null);
    textarea.current?.focus();
  }

  /** Returns true when the key belonged to the mention list. */
  function handleMentionKey(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!mention || candidates.length === 0) return false;
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    if (event.key in moves) {
      setMention({ ...mention, index: Math.max(0, Math.min(candidates.length - 1, mention.index + moves[event.key])) });
    } else if (event.key === "Enter" || event.key === "Tab") {
      insertMention(candidates[mention.index]);
    } else if (event.key === "Escape") {
      setMention(null);
    } else {
      return false;
    }
    event.preventDefault();
    return true;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (handleMentionKey(event)) return;
    onKeyDown?.();
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <div className="composer">
      <input ref={fileInput} type="file" aria-label="Attach files" multiple hidden onChange={chooseFiles} accept={ACCEPTED} />
      {(files.length > 0 || references.length > 0) && (
        <div className="composer-chips">
          {files.map((file, index) => (
            <span key={`${file.name}-${index}`} className="badge">
              {file.name} ({formatFileSize(file.size)})
              <button type="button" aria-label={`Remove attachment ${file.name}`} onClick={() => setFiles(files.filter((_, position) => position !== index))}><X size={13} aria-hidden="true" /></button>
            </span>
          ))}
          {references.map((ref) => (
            <span key={`${ref.type}-${ref.id}`} className="badge">
              {ref.name}
              <button type="button" aria-label={`Remove link to ${ref.name}`} onClick={() => setReferences(references.filter((item) => item !== ref))}><X size={13} aria-hidden="true" /></button>
            </span>
          ))}
        </div>
      )}
      {rejected.length > 0 && <p role="alert" className="form-error" style={{ padding: "4px 13px 0" }}>Not attached, over 10 MB: {rejected.join(", ")}</p>}
      {picking && <ReferencePicker onSelect={addReference} onClose={() => setPicking(false)} />}
      {candidates.length > 0 && (
        <div className="popover-above" role="listbox" aria-label="People to mention">
          {candidates.map((member, index) => (
            <button
              key={member.id}
              type="button"
              role="option"
              aria-selected={index === mention?.index}
              className="menu-item"
              style={index === mention?.index ? { background: "var(--surface-overlay)" } : undefined}
              onMouseDown={(event) => { event.preventDefault(); insertMention(member); }}
            >
              <Initials name={member.user.name} small />{member.user.name}
            </button>
          ))}
        </div>
      )}
      <textarea ref={textarea} aria-label={`Message #${channelName}`} value={body} onChange={(event) => change(event.target.value)} onKeyDown={handleKeyDown} placeholder="Write a message..." rows={1} disabled={disabled} />
      <div className="composer-bar">
        <ComposerButton icon={Paperclip} label="Attach a file" onClick={() => fileInput.current?.click()} />
        <ComposerButton icon={Briefcase} label="Link a case or patient" onClick={() => setPicking(true)} />
        <ComposerButton icon={Bold} label="Bold" onClick={() => wrap("**")} />
        <ComposerButton icon={Italic} label="Italic" onClick={() => wrap("*")} />
        <ComposerButton icon={Code} label="Code" onClick={() => wrap("`")} />
        <Button size="sm" variant="primary" disabled={!canSend} onClick={submit}>Send</Button>
      </div>
    </div>
  );
}

function ComposerButton({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button type="button" className="btn btn-ghost btn-icon btn-sm" title={label} aria-label={label} onClick={onClick}>
      <Icon size={16} aria-hidden="true" />
    </button>
  );
}
