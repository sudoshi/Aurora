import { AbbyAvatar } from "@/components/ui/AbbyAvatar";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, History, SquarePen, X } from "lucide-react";
import { OutsideModelNotice } from "@/components/ui/OutsideModelNotice";
import { useAbbyContext } from "@/hooks/useAbbyContext";
import { useAbbyStore } from "@/stores/abbyStore";
import { AbbyComposer } from "./abby/AbbyComposer";
import { AbbyHistoryList } from "./abby/AbbyHistoryList";
import { AbbyMessageList } from "./abby/AbbyMessageList";
import { CONTEXT_LABELS, CONTEXT_SUGGESTIONS } from "./abby/abbyPanel.utils";
import { useAbbyChat } from "./abby/useAbbyChat";

export function AbbyPanel() {
  const panelOpen = useAbbyStore((state) => state.panelOpen);
  const setPanelOpen = useAbbyStore((state) => state.setPanelOpen);
  const { pageContext, pageName } = useAbbyContext();
  const chat = useAbbyChat(panelOpen, pageContext);
  const [historyOpen, setHistoryOpen] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);

  // Take focus when the panel opens and give it back when it closes.
  useEffect(() => {
    if (!panelOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => input.current?.focus(), 50);
    return () => {
      window.clearTimeout(timer);
      previous?.focus?.();
    };
  }, [panelOpen]);

  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (historyOpen) setHistoryOpen(false);
      else setPanelOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [panelOpen, historyOpen, setPanelOpen]);

  if (!panelOpen) return null;
  const about = CONTEXT_LABELS[pageContext] ?? pageName;

  function startNew() {
    chat.startNew();
    setHistoryOpen(false);
    input.current?.focus();
  }

  return (
    <div className="abby-dock relative" role="dialog" aria-label="Abby AI">
      <div className="ai-panel-header">
        <AbbyAvatar size={32} />
        <h2 className="panel-title">Abby</h2>
        <span className="section-note" style={{ flex: 1 }}>{about}</span>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Conversation history" title="Conversation history" aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}><History size={16} aria-hidden="true" /></button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="New chat" title="New chat" onClick={startNew}><SquarePen size={16} aria-hidden="true" /></button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Close AI panel" title="Close" onClick={() => setPanelOpen(false)}><X size={17} aria-hidden="true" /></button>
      </div>
      {historyOpen && (
        <div className="abby-overlay">
          <div className="ai-panel-header">
            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Back to chat" onClick={() => setHistoryOpen(false)}><ChevronLeft size={17} aria-hidden="true" /></button>
            <h3 className="panel-title">Conversation history</h3>
          </div>
          <div className="commons-scroll" style={{ padding: "10px 12px" }}>
            <AbbyHistoryList history={chat.history} activeId={chat.conversationId} onOpened={() => { setHistoryOpen(false); input.current?.focus(); }} />
          </div>
        </div>
      )}
      <AbbyMessageList messages={chat.messages} isStreaming={chat.isStreaming} starters={CONTEXT_SUGGESTIONS[pageContext] ?? CONTEXT_SUGGESTIONS.general} onSend={(text) => void chat.send(text)} />
      <OutsideModelNotice className="px-3 pb-2" />
      <AbbyComposer inputRef={input} placeholder={`Ask Abby about ${about.charAt(0).toLowerCase()}${about.slice(1)}`} disabled={chat.isStreaming} onSend={(text) => void chat.send(text)} />
    </div>
  );
}
