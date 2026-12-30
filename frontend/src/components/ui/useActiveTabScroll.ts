import { useLayoutEffect, useRef } from "react";

/** Reveal deep links and keep the selected view visible when an adjacent
 * panel opens. Scroll only this strip so the work area never jumps. */
export function useActiveTabScroll(active: string) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const strip = bar.current;
    const tab = strip?.querySelector<HTMLElement>('[aria-selected="true"],[aria-current="page"]');
    if (!strip || !tab) return;
    const showTab = () => {
      const bounds = strip.getBoundingClientRect();
      const item = tab.getBoundingClientRect();
      if (item.left < bounds.left + 2 || item.right > bounds.right - 2) {
        strip.scrollLeft += item.left - bounds.left - (bounds.width - item.width) / 2;
      }
    };
    showTab();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(showTab);
    observer.observe(strip);
    observer.observe(tab);
    return () => observer.disconnect();
  }, [active]);
  return bar;
}
