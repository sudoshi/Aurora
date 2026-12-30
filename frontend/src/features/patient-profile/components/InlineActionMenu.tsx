import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckSquare, Flag, MessageSquare, MoreVertical } from "lucide-react";
import type { ClinicalDomain } from "../types/collaboration";
import { useRecordPanel } from "./record/RecordPanelContext";
import { FlagDialog, TaskDialog } from "./record/RecordDialogs";

interface InlineActionMenuProps {
  recordRef: string;
  domain: ClinicalDomain;
  patientId: number;
  /** Names the record for screen readers and in the dialogs. */
  label?: string;
}

const MENU_WIDTH = 190;

/** Flag, assign or discuss one entry of the record. */
export function InlineActionMenu({ recordRef, domain, patientId, label }: InlineActionMenuProps) {
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [dialog, setDialog] = useState<"flag" | "task" | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const panel = useRecordPanel();

  useEffect(() => {
    if (!position) return;
    menu.current?.querySelector("button")?.focus();
    const close = (event: Event) => {
      if (event instanceof MouseEvent && menu.current?.contains(event.target as Node)) return;
      setPosition(null);
    };
    const keys = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Tab") {
        if (event.key === "Escape") event.preventDefault();
        setPosition(null);
        button.current?.focus();
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const items = [...(menu.current?.querySelectorAll("button") ?? [])];
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(items.indexOf(document.activeElement as HTMLButtonElement) + step + items.length) % items.length]?.focus();
    };
    document.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, true);
    document.addEventListener("keydown", keys);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", close, true);
      document.removeEventListener("keydown", keys);
    };
  }, [position]);

  const toggle = () => {
    const box = button.current?.getBoundingClientRect();
    if (position || !box) return setPosition(null);
    setPosition({ top: Math.min(box.bottom + 4, window.innerHeight - 130), left: Math.max(8, box.right - MENU_WIDTH) });
  };
  const choose = (action: () => void) => {
    // A menu item disappears on selection. Return a dialog to its row instead.
    button.current?.focus({ preventScroll: true });
    setPosition(null);
    action();
  };

  return (
    <>
      <button ref={button} type="button" className="btn btn-ghost btn-icon btn-sm" aria-haspopup="menu" aria-expanded={position !== null} aria-label={label ? `Actions for ${label}` : "Row actions"} onClick={toggle}>
        <MoreVertical size={15} aria-hidden="true" />
      </button>
      {position && createPortal(
        <div ref={menu} role="menu" className="row-menu" style={{ ...position, width: MENU_WIDTH }}>
          <button type="button" role="menuitem" onClick={() => choose(() => setDialog("flag"))}><Flag size={14} aria-hidden="true" />Flag for review</button>
          <button type="button" role="menuitem" onClick={() => choose(() => setDialog("task"))}><CheckSquare size={14} aria-hidden="true" />Create task</button>
          {panel && <button type="button" role="menuitem" onClick={() => choose(() => panel.openPanel("discuss", [recordRef]))}><MessageSquare size={14} aria-hidden="true" />Discuss</button>}
        </div>,
        document.body,
      )}
      {dialog === "flag" && <FlagDialog patientId={patientId} domain={domain} refs={[recordRef]} subject={label} onClose={() => setDialog(null)} />}
      {dialog === "task" && <TaskDialog patientId={patientId} domain={domain} recordRef={recordRef} subject={label} onClose={() => setDialog(null)} />}
    </>
  );
}
