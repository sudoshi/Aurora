import { useCallback, useRef, useState } from "react";
import { ClipboardCheck, MoreHorizontal, Pencil, Pin, Trash2 } from "lucide-react";
import { opensUpward, useDismiss } from "../../hooks/useDismiss";

interface MessageActionMenuProps {
  canEdit: boolean;
  canDelete: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onPin: () => void;
  onRequestReview: () => void;
}

export function MessageActionMenu({ canEdit, canDelete, onEdit, onDelete, onPin, onRequestReview }: MessageActionMenuProps) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  const actions = [
    { label: "Pin to channel", icon: Pin, run: onPin, shown: true },
    { label: "Request review", icon: ClipboardCheck, run: onRequestReview, shown: true },
    { label: "Edit", icon: Pencil, run: onEdit, shown: canEdit },
    { label: "Delete", icon: Trash2, run: onDelete, shown: canDelete, danger: true },
  ].filter((action) => action.shown);

  return (
    <div ref={ref} className="relative">
      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Message actions" title="More" aria-expanded={open} aria-haspopup="menu" onClick={(event) => { setUp(opensUpward(event.currentTarget)); setOpen(!open); }}>
        <MoreHorizontal size={16} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className={up ? "menu is-up" : "menu"} style={{ minWidth: 180 }}>
          {actions.map(({ label, icon: Icon, run, danger }) => (
            <button key={label} type="button" role="menuitem" className={danger ? "menu-item is-danger" : "menu-item"} onClick={() => { close(); run(); }}>
              <Icon size={15} aria-hidden="true" />{label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
