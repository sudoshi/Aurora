import { useCallback, type ReactNode } from "react";

/** Long read-only dialogs need a way to scroll by keyboard. Avoid inserting an
 * extra Tab stop in a short confirmation. */
export function ScrollableBody({ id, className, children }: { id?: string; className: string; children: ReactNode }) {
  const body = useCallback((node: HTMLDivElement | null) => {
    if (!node || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      if (node.scrollHeight > node.clientHeight + 1) node.tabIndex = 0;
      else node.removeAttribute("tabindex");
    };
    const size = new ResizeObserver(measure);
    const observeContent = () => {
      size.disconnect();
      size.observe(node);
      for (const child of node.children) size.observe(child);
      measure();
    };
    observeContent();
    const changes = new MutationObserver(observeContent);
    changes.observe(node, { childList: true });
    return () => {
      size.disconnect();
      changes.disconnect();
    };
  }, []);
  return (
    <div id={id} className={className} ref={body} onFocus={({ target }) => {
      // Browsers may reveal only the caret above a fixed action row. Keep
      // the editor and its label in view when navigating a zoomed dialog.
      if (target instanceof HTMLTextAreaElement) {
        target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      }
    }}>
      {children}
    </div>
  );
}
