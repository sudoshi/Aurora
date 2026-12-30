import { useEffect, useRef, useState } from "react";
import { Info } from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { AboutAbbyModal } from "@/components/layout/AboutAbbyModal";
import { AbbyComposer } from "@/components/layout/abby/AbbyComposer";
import { AbbyHistoryList } from "@/components/layout/abby/AbbyHistoryList";
import { AbbyMessageList } from "@/components/layout/abby/AbbyMessageList";
import { useAbbyChat } from "@/components/layout/abby/useAbbyChat";
import { OutsideModelNotice } from "@/components/ui/OutsideModelNotice";
import { Button } from "@/components/ui/Button";

const STARTERS = [
  "What should a tumor board case summary include?",
  "Help me draft a clinical question for a case",
  "Explain RECIST 1.1 response categories",
  "Which ACMG criteria apply to a truncating variant?",
];

export default function AskAbbyChannel() {
  const chat = useAbbyChat(true, "commons_ask_abby");
  const input = useRef<HTMLTextAreaElement>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => input.current?.focus(), []);
  const history = <AbbyHistoryList history={chat.history} activeId={chat.conversationId} onOpened={() => setHistoryOpen(false)} />;

  return (
    <div className="abby-page">
      <div className="abby-page-talk">
        <AbbyMessageList messages={chat.messages} isStreaming={chat.isStreaming} starters={STARTERS} onSend={(text) => void chat.send(text)} />
        <OutsideModelNotice className="px-3 pb-2" />
        <AbbyComposer inputRef={input} placeholder="Ask Abby a clinical question" disabled={chat.isStreaming} onSend={(text) => void chat.send(text)} />
      </div>
      <aside className="abby-page-history" aria-label="Past conversations">
        <div className="toolbar" style={{ marginBottom: 14 }}>
          <Button size="sm" onClick={chat.startNew}>New chat</Button>
          <Button size="sm" variant="ghost" onClick={() => setAboutOpen(true)}><Info size={15} aria-hidden="true" />About Abby</Button>
        </div>
        <div className="section-head"><h3 className="section-title">Past conversations</h3></div>
        {history}
      </aside>
      <Button size="sm" className="abby-history-btn" style={{ position: "absolute", right: 10, top: 10 }} onClick={() => setHistoryOpen(true)}>History</Button>
      <Drawer open={historyOpen} onClose={() => setHistoryOpen(false)} title="Past conversations" footer={<Button onClick={() => { chat.startNew(); setHistoryOpen(false); }}>New chat</Button>}>{history}</Drawer>
      <AboutAbbyModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
