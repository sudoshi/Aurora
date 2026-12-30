import { TextCursorInput, Trash2 } from "lucide-react";
import { formatDate } from "@/lib/dates";
import type { AbbyHistory } from "./useAbbyChat";

interface AbbyHistoryListProps {
  history: AbbyHistory;
  activeId: number | null;
  onOpened?: () => void;
}

export function AbbyHistoryList({ history, activeId, onOpened }: AbbyHistoryListProps) {
  async function open(id: number) {
    if (await history.load(id)) onOpened?.();
  }

  return (
    <>
      {history.error && <p role="alert" className="notice notice-critical">{history.error}</p>}
      {history.items.length === 0 && !history.error && <p className="section-note">No past conversations. Each one is saved here when you ask the first question.</p>}
      <ul className="rows" aria-busy={history.loading}>
        {history.items.map((item) => {
          const title = item.title || "Untitled";
          return (
            <li key={item.id} className="convo" data-active={item.id === activeId}>
              <button type="button" disabled={history.loading} onClick={() => void open(item.id)}>
                <span className="row-title">{title}</span>
                <span className="row-meta">{formatDate(item.created_at)}, {item.messages_count} messages</span>
              </button>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Title ${title} after its first question`} title="Title it after the first question" onClick={() => void history.retitle(item.id)}><TextCursorInput size={14} aria-hidden="true" /></button>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete conversation ${title}`} title="Delete conversation" onClick={() => void history.remove(item.id)}><Trash2 size={14} aria-hidden="true" /></button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
