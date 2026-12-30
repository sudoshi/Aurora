import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";
import { useUpdateMessage } from "../../api";

interface EditMessageInlineProps {
  messageId: number;
  originalBody: string;
  slug: string;
  onClose: () => void;
}

export function EditMessageInline({ messageId, originalBody, slug, onClose }: EditMessageInlineProps) {
  const [body, setBody] = useState(originalBody);
  const ref = useRef<HTMLTextAreaElement>(null);
  const update = useUpdateMessage();

  useEffect(() => ref.current?.focus(), []);

  function save() {
    const trimmed = body.trim();
    if (!trimmed || trimmed === originalBody) return onClose();
    update.mutate({ id: messageId, body: trimmed, slug }, { onSuccess: onClose });
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Escape") onClose();
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      save();
    }
  }

  return (
    <div style={{ marginTop: 4 }}>
      <textarea ref={ref} aria-label="Edit message" className="form-input form-textarea" rows={3} value={body} onChange={(event) => setBody(event.target.value)} onKeyDown={onKeyDown} />
      {update.isError && <p role="alert" className="form-error">{apiErrorMessage(update.error, "The change was not saved. Try again.")}</p>}
      <div className="toolbar" style={{ marginTop: 8 }}>
        <Button size="sm" variant="primary" disabled={update.isPending} onClick={save}>Save</Button>
        <Button size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </div>
  );
}
