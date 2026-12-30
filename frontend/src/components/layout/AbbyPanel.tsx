import { AbbyAvatar } from "@/components/ui/AbbyAvatar";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, History, SquarePen, X } from "lucide-react";
import { OutsideModelNotice } from "@/components/ui/OutsideModelNotice";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useModalFocus } from "@/hooks/useModalFocus";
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
  const dock = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const overlay = useMediaQuery("(max-width: 1180px)");
  const close = () => {
    if (historyOpen) setHistoryOpen(false);
    else setPanelOpen(false);
  };
  useModalFocus(dock, panelOpen && overlay, close, input);

  useEffect(() => {
    if (!panelOpen || overlay) return;
    const previous = document.activeElement as HTMLElement | null;
    return () => previous?.focus?.();
  }, [panelOpen, overlay]);

  useEffect(() => {
    if (panelOpen) (historyOpen ? back : input).current?.focus();
  }, [panelOpen, historyOpen]);

  useEffect(() => {
    if (!panelOpen || overlay) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.repeat || event.isComposing) return;
      if (event.target !== document && !dock.current?.contains(event.target as Node)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (historyOpen) setHistoryOpen(false);
      else setPanelOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [panelOpen, historyOpen, setPanelOpen, overlay]);

  if (!panelOpen) return null;
  const about = CONTEXT_LABELS[pageContext] ?? pageName;

  function startNew() {
    chat.startNew();
    setHistoryOpen(false);
    input.current?.focus();
  }

  return (
    <>
    {overlay && <div className="drawer-backdrop" onClick={close} />}
    <div className="abby-dock relative" ref={dock} role="dialog" aria-modal={overlay || undefined} aria-label="Abby AI" tabIndex={-1}>
      <div className="abby-chat" hidden={historyOpen}>
      <div className="ai-panel-header">
        <AbbyAvatar size={32} />
        <h2 className="panel-title">Abby</h2>
        <span className="section-note" style={{ flex: 1 }}>{about}</span>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Conversation history" title="Conversation history" aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}><History size={16} aria-hidden="true" /></button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="New chat" title="New chat" onClick={startNew}><SquarePen size={16} aria-hidden="true" /></button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Close AI panel" title="Close" onClick={() => setPanelOpen(false)}><X size={17} aria-hidden="true" /></button>
      </div>
      {["patient_profile", "case_detail", "imaging", "genomics"].includes(pageContext) &&
        <p className="abby-scope section-note">Chat history follows you between records. Start a new chat when changing patients.</p>}
      <AbbyMessageList messages={chat.messages} isStreaming={chat.isStreaming} starters={CONTEXT_SUGGESTIONS[pageContext] ?? CONTEXT_SUGGESTIONS.general} onSend={(text) => void chat.send(text)} />
      <OutsideModelNotice className="px-3 pb-2" />
      <AbbyComposer inputRef={input} placeholder={`Ask Abby about ${about.charAt(0).toLowerCase()}${about.slice(1)}`} disabled={chat.isStreaming} onSend={(text) => void chat.send(text)} />
      </div>
      {historyOpen && (
        <div className="abby-overlay">
          <div className="ai-panel-header">
            <button type="button" ref={back} className="btn btn-ghost btn-icon btn-sm" aria-label="Back to chat" onClick={() => setHistoryOpen(false)}><ChevronLeft size={17} aria-hidden="true" /></button>
            <h3 className="panel-title">Conversation history</h3>
          </div>
          <div className="commons-scroll" style={{ padding: "10px 12px" }}>
            <AbbyHistoryList history={chat.history} activeId={chat.conversationId} onOpened={() => { setHistoryOpen(false); input.current?.focus(); }} />
          </div>
        </div>
      )}
    </div>
    </>
  );
}
