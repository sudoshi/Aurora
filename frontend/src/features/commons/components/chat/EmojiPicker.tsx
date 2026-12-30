import { useCallback, useRef, useState } from "react";
import { SmilePlus } from "lucide-react";
import { opensUpward, useDismiss } from "../../hooks/useDismiss";
import { EMOJI } from "./emoji";

/** An "Add reaction" button and the six reactions it offers. */
export function EmojiPicker({ onSelect }: { onSelect: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  return (
    <div ref={ref} className="relative">
      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Add reaction" title="Add reaction" aria-expanded={open} onClick={(event) => { setUp(opensUpward(event.currentTarget)); setOpen(!open); }}>
        <SmilePlus size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className={up ? "menu is-up" : "menu"} style={{ minWidth: 0 }}>
          <div className="emoji-row">
            {Object.entries(EMOJI).map(([key, { emoji, label }]) => (
              <button key={key} type="button" aria-label={label} title={label} onClick={() => { onSelect(key); close(); }}>{emoji}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
