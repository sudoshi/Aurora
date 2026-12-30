import { useCallback, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { formatDateTime } from "@/lib/dates";
import { useMarkNotificationsRead, useNotifications, useUnreadNotificationCount } from "../../api";
import { useDismiss } from "../../hooks/useDismiss";
import type { CommonsNotification } from "../../types";
import { plainText } from "../../utils/text";

export function NotificationBell({ align = "left" }: { align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { data: count = 0 } = useUnreadNotificationCount();
  const { data: notifications = [], isLoading, isError, isFetching, refetch } = useNotifications();
  const markRead = useMarkNotificationsRead();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  function openItem(item: CommonsNotification) {
    if (!item.read_at) markRead.mutate([item.id]);
    if (item.channel) navigate(`/commons/${item.channel.slug}${item.message_id ? `?highlight=${item.message_id}` : ""}`);
    close();
  }

  const shown = count > 9 ? "9+" : String(count);
  return (
    <div ref={ref} className="relative" onBlur={(e) => {
      if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) close();
    }}>
      <button type="button" className="btn btn-ghost btn-icon relative" aria-label={count > 0 ? `Notifications, ${shown} unread` : "Notifications"} title="Notifications" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        <Bell size={17} aria-hidden="true" />
        {count > 0 && <span className="nav-count" style={{ position: "absolute", top: 1, right: 0, minWidth: 16, padding: "0 4px", lineHeight: "16px", fontSize: "0.6875rem" }}>{shown}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications" className={align === "left" ? "menu notifications is-left" : "menu notifications"}>
          <div className="section-head" style={{ margin: 0, padding: "11px 14px" }}>
            <h2 className="section-title">Notifications</h2>
            {notifications.some((item) => !item.read_at) && <button type="button" className="link" onClick={() => markRead.mutate(undefined)}>Mark all read</button>}
          </div>
          <div className="notifications-list">
            {isLoading && <p className="panel-empty">Loading</p>}
            {isError && <div style={{ padding: 10 }}><QueryErrorState compact message="Unable to load notifications." onRetry={() => void refetch()} isRetrying={isFetching} /></div>}
            {!isLoading && !isError && notifications.length === 0 && <p className="panel-empty">No notifications yet. Replies, mentions, direct messages and review requests appear here.</p>}
            {!isError && notifications.slice(0, 20).map((item) => (
              <button key={item.id} type="button" className={item.read_at ? "notification" : "notification is-unread"} onClick={() => openItem(item)}>
                <span className="row-main">
                  <strong className="row-title" style={{ fontWeight: item.read_at ? 400 : 600 }}>{item.title}</strong>
                  {item.body && <span className="row-meta clamp-3">{plainText(item.body)}</span>}
                  <span className="row-meta">{item.channel ? `#${item.channel.slug}, ` : ""}{formatDateTime(item.created_at)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
