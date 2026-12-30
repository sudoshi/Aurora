import { ScrollableBody } from "./ScrollableBody";
import { SyntheticBetaNotice } from "./SyntheticBetaNotice";
import { useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useModalFocus } from "@/hooks/useModalFocus";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  size?: "sm" | "md" | "lg" | "xl" | "full";
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Modal({
  open,
  onClose,
  title,
  size = "md",
  footer,
  children,
  className,
}: ModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useModalFocus(modalRef, open, onClose);

  if (!open) return null;

  return createPortal(
    <div className="modal-container">
        <div className="modal-backdrop" onClick={onClose} />
        <div
          ref={modalRef}
          className={cn(
            "modal",
            size === "sm" && "modal-sm",
            size === "lg" && "modal-lg",
            size === "xl" && "modal-xl",
            size === "full" && "modal-full",
            className,
          )}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
        >
          {title && (
            <div className="modal-header">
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
          )}
          <ScrollableBody className="modal-body">{children}</ScrollableBody>
          {footer && <div className="modal-footer">{footer}</div>}
        </div>
    </div>,
    document.body,
  );
}
