import { useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";
import type { Announcement, Channel } from "../../types";
import { useCreateAnnouncement, useUpdateAnnouncement } from "../../api";
import { ANNOUNCEMENT_CATEGORIES } from "./categories";

interface AnnouncementFormProps {
  /** The announcement to change; a new one is posted without it. */
  announcement?: Announcement;
  channels: Channel[];
  onClose: () => void;
}

/** datetime-local wants local time without a zone. */
function toLocalInput(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function AnnouncementForm({ announcement, channels, onClose }: AnnouncementFormProps) {
  const create = useCreateAnnouncement();
  const update = useUpdateAnnouncement();
  const [title, setTitle] = useState(announcement?.title ?? "");
  const [body, setBody] = useState(announcement?.body ?? "");
  const [category, setCategory] = useState<string>(announcement?.category ?? "general");
  const [channelSlug, setChannelSlug] = useState("");
  const [isPinned, setIsPinned] = useState(announcement?.is_pinned ?? false);
  const [expires, setExpires] = useState(toLocalInput(announcement?.expires_at));
  const pending = create.isPending || update.isPending;
  const error = create.error ?? update.error;

  function submit(event: FormEvent) {
    event.preventDefault();
    const fields = { title: title.trim(), body: body.trim(), category, is_pinned: isPinned };
    const expiry = expires ? new Date(expires).toISOString() : null;
    if (announcement) update.mutate({ id: announcement.id, ...fields, expires_at: expiry }, { onSuccess: onClose });
    else create.mutate({ ...fields, channel_slug: channelSlug || undefined, expires_at: expiry ?? undefined }, { onSuccess: onClose });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={announcement ? "Edit announcement" : "New announcement"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="announcement-form" variant="primary" disabled={pending || !title.trim() || !body.trim()}>{pending ? "Saving" : announcement ? "Save" : "Post"}</Button>
        </>
      }
    >
      <form id="announcement-form" onSubmit={submit}>
        <div className="form-group">
          <label className="form-label" htmlFor="announcement-title">Title</label>
          <input id="announcement-title" autoFocus maxLength={255} className="form-input" value={title} onChange={(event) => setTitle(event.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="announcement-body">Text</label>
          <textarea id="announcement-body" maxLength={10000} rows={6} className="form-input form-textarea" value={body} onChange={(event) => setBody(event.target.value)} />
          <p className="form-helper">Markdown works: **bold**, lists and links.</p>
        </div>
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label" htmlFor="announcement-category">Category</label>
            <select id="announcement-category" className="form-input form-select" value={category} onChange={(event) => setCategory(event.target.value)}>
              {ANNOUNCEMENT_CATEGORIES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          {!announcement && (
            <div className="form-group">
              <label className="form-label" htmlFor="announcement-channel">Audience</label>
              <select id="announcement-channel" className="form-input form-select" value={channelSlug} onChange={(event) => setChannelSlug(event.target.value)}>
                <option value="">Everyone</option>
                {channels.map((channel) => <option key={channel.id} value={channel.slug}>#{channel.slug}</option>)}
              </select>
            </div>
          )}
          <div className="form-group">
            <label className="form-label" htmlFor="announcement-expires">Stop showing after (optional)</label>
            <input id="announcement-expires" type="datetime-local" className="form-input" value={expires} onChange={(event) => setExpires(event.target.value)} />
          </div>
        </div>
        <label className="form-check"><input type="checkbox" checked={isPinned} onChange={(event) => setIsPinned(event.target.checked)} />Keep at the top</label>
        {error && <p role="alert" className="form-error">{apiErrorMessage(error, "The announcement was not saved. Try again.")}</p>}
      </form>
    </Modal>
  );
}
