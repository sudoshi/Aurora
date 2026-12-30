import { useLayoutEffect, useRef, type RefObject } from "react";

const layers: HTMLElement[] = [];
let previousOverflow = "";

function focusableIn(layer: HTMLElement) {
  return Array.from(layer.querySelectorAll<HTMLElement>(
    "a[href], button, input, select, textarea, summary, [tabindex], [contenteditable=true]",
  )).filter((node) =>
    node.tabIndex >= 0 && !node.matches(":disabled, [type='hidden']") &&
    !node.closest("[hidden], [inert]") && node.offsetParent !== null &&
    getComputedStyle(node).visibility !== "hidden",
  );
}

/** Only the top dialog handles Tab and Escape. Inline callbacks must never
 * reset the current field on each keystroke. */
export function useModalFocus(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  onClose: () => void,
  initial?: RefObject<HTMLElement | null>,
) {
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; }, [onClose]);
  useLayoutEffect(() => {
    const layer = ref.current;
    if (!open || !layer) return;
    const trigger = document.activeElement;
    if (layers.length === 0) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    const previousLayer = layers.at(-1);
    layers.push(layer);

    const handleKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || layers.at(-1) !== layer) return;
      if (e.key === "Escape" && !e.repeat) {
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key !== "Tab") return;
      const stops = focusableIn(layer);
      const active = document.activeElement;
      const outside = active === layer || !layer.contains(active);
      if (!stops.length || outside || active === (e.shiftKey ? stops.at(0) : stops.at(-1))) {
        e.preventDefault();
        ((e.shiftKey ? stops.at(-1) : stops[0]) ?? layer).focus();
      }
    };

    document.addEventListener("keydown", handleKey);
    (initial?.current ?? layer).focus();
    // When a modal opens above a drawer, only its contents should be
    // available to assistive technology and keyboard navigation.
    if (previousLayer && !previousLayer.contains(layer)) {
      previousLayer.setAttribute("inert", "");
      previousLayer.setAttribute("aria-hidden", "true");
    }
    return () => {
      document.removeEventListener("keydown", handleKey);
      const wasTop = layers.at(-1) === layer;
      layers.splice(layers.lastIndexOf(layer), 1);
      if (!layers.length) document.body.style.overflow = previousOverflow;
      layer.removeAttribute("inert");
      layer.removeAttribute("aria-hidden");
      if (!wasTop) return;
      const parent = layers.at(-1);
      parent?.removeAttribute("inert");
      parent?.removeAttribute("aria-hidden");
      // A child may replace its parent rather than return to it.
      if (trigger instanceof HTMLElement && trigger.isConnected && (!parent || parent.contains(trigger))) {
        trigger.focus();
      } else {
        parent?.focus();
      }
    };
  }, [ref, initial, open]);
}
