import { useEffect, type RefObject } from "react";

/** Closes a popover on Escape or on a press outside it. */
export function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void): void {
  useEffect(() => {
    if (!open) return;
    const onPress = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.repeat || event.isComposing) return;
      if (document.querySelector('[aria-modal="true"]') && !ref.current?.closest('[aria-modal="true"]')) return;
      event.preventDefault();
      ref.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
      onClose();
    };
    document.addEventListener("mousedown", onPress);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPress);
      document.removeEventListener("keydown", onKey);
    };
  }, [ref, open, onClose]);
}

/** True when a menu below this button would fall behind the composer. */
export function opensUpward(button: HTMLElement): boolean {
  return button.getBoundingClientRect().bottom > window.innerHeight - 360;
}
