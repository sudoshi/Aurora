import { ScrollableBody } from "./ScrollableBody";
import { SyntheticBetaNotice } from "./SyntheticBetaNotice";
import { useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useModalFocus } from "@/hooks/useModalFocus";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  size?: "md" | "lg" | "xl";
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Drawer({
  open,
  onClose,
  title,
  size = "md",
  footer,
  children,
  className,
}: DrawerProps) {
  const drawerRef = useRef<HTMLDivElement>(null);
  useModalFocus(drawerRef, open, onClose);

  if (!open) return null;

  return createPortal(
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <div
        ref={drawerRef}
        className={cn(
          "drawer",
          size === "lg" && "drawer-lg",
          size === "xl" && "drawer-xl",
          className,
        )}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div className="drawer-header">
          <h2 className="modal-title">{title}</h2>
          <SyntheticBetaNotice />
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <ScrollableBody className="drawer-body">{children}</ScrollableBody>
        {footer && <div className="drawer-footer">{footer}</div>}
      </div>
    </>,
    document.body,
  );
}
