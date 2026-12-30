import { useState } from "react";
import { Bookmark, BookmarkCheck, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useAuthStore } from "@/stores/authStore";
import type { Announcement, Channel } from "../../types";
import { useAnnouncements, useDeleteAnnouncement, useToggleBookmark } from "../../api";
import { ConfirmDelete } from "../ConfirmDelete";
import { MessageBody } from "../chat/MessageBody";
import { AnnouncementForm } from "./AnnouncementForm";
import { ANNOUNCEMENT_CATEGORIES } from "./categories";

type Editor = { kind: "new" } | { kind: "edit" | "delete"; announcement: Announcement } | null;

export function AnnouncementBoard({ channels }: { channels: Channel[] }) {
  const userId = useAuthStore((state) => state.user?.id);
  const [channelSlug, setChannelSlug] = useState("");
  const [category, setCategory] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [editor, setEditor] = useState<Editor>(null);
  const { data = [], isLoading, isError, isFetching, refetch } = useAnnouncements(channelSlug || undefined, category || undefined);
  const remove = useDeleteAnnouncement();
  const bookmark = useToggleBookmark();
  const shown = savedOnly ? data.filter((item) => item.is_bookmarked) : data;
  const channelName = (id: number | null) => channels.find((channel) => channel.id === id)?.slug;

  return (
    <div className="commons-scroll">
      <div className="commons-view">
        <div className="toolbar">
          <select aria-label="Audience" className="form-input form-select" style={{ width: "auto" }} value={channelSlug} onChange={(event) => setChannelSlug(event.target.value)}>
            <option value="">For everyone</option>
            {channels.map((channel) => <option key={channel.id} value={channel.slug}>For everyone and #{channel.slug}</option>)}
          </select>
          <select aria-label="Category" className="form-input form-select" style={{ width: "auto" }} value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">All categories</option>
            {ANNOUNCEMENT_CATEGORIES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
          <button type="button" className="filter-chip" aria-pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)}>Saved</button>
          <Button variant="primary" size="sm" className="ml-auto" onClick={() => setEditor({ kind: "new" })}>New announcement</Button>
        </div>
        {isLoading && <div className="skeleton skeleton-card" style={{ marginTop: 20 }} />}
        {isError && <QueryErrorState message="Unable to load announcements." onRetry={() => void refetch()} isRetrying={isFetching} />}
        {!isLoading && !isError && shown.length === 0 && (
          <div className="empty-state">
            <p className="empty-title">{savedOnly ? "Nothing saved" : "No announcements"}</p>
            <p className="empty-message">{savedOnly ? "Save an announcement with its bookmark to find it here." : "Post one to tell everyone, or a single channel, about a change that matters."}</p>
          </div>
        )}
        <div style={{ marginTop: 10 }}>
          {shown.map((item) => (
            <article key={item.id} className="announcement">
              <div className="announcement-head">
                <div>
                  <h3>{item.title}</h3>
                  <p className="section-note" style={{ marginTop: 3 }}>
                    {item.user?.name ? `${item.user.name}, ` : ""}{formatDateTime(item.created_at)}
                    {channelName(item.channel_id) ? ` in #${channelName(item.channel_id)}` : ""}
                    {item.expires_at ? `, shown until ${formatDate(item.expires_at)}` : ""}
                  </p>
                </div>
                {item.is_pinned && <Badge>Pinned</Badge>}
                <Badge>{ANNOUNCEMENT_CATEGORIES.find(({ value }) => value === item.category)?.label ?? item.category}</Badge>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-pressed={item.is_bookmarked ?? false} aria-label={item.is_bookmarked ? `Remove ${item.title} from saved` : `Save ${item.title}`} title={item.is_bookmarked ? "Saved" : "Save"} disabled={bookmark.isPending} onClick={() => bookmark.mutate(item.id)}>
                  {item.is_bookmarked ? <BookmarkCheck size={16} aria-hidden="true" /> : <Bookmark size={16} aria-hidden="true" />}
                </button>
                {item.user_id === userId && (
                  <>
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Edit ${item.title}`} title="Edit" onClick={() => setEditor({ kind: "edit", announcement: item })}><Pencil size={15} aria-hidden="true" /></button>
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete ${item.title}`} title="Delete" onClick={() => { remove.reset(); setEditor({ kind: "delete", announcement: item }); }}><Trash2 size={15} aria-hidden="true" /></button>
                  </>
                )}
              </div>
              <div style={{ marginTop: 8 }}><MessageBody body={item.body} /></div>
            </article>
          ))}
        </div>
      </div>
      {editor?.kind === "new" && <AnnouncementForm channels={channels} onClose={() => setEditor(null)} />}
      {editor?.kind === "edit" && <AnnouncementForm announcement={editor.announcement} channels={channels} onClose={() => setEditor(null)} />}
      {editor?.kind === "delete" && (
        <ConfirmDelete title="Delete announcement" text={`“${editor.announcement.title}” is removed for everyone.`} isPending={remove.isPending} error={remove.error} onClose={() => setEditor(null)} onConfirm={() => remove.mutate(editor.announcement.id, { onSuccess: () => setEditor(null) })} />
      )}
    </div>
  );
}
