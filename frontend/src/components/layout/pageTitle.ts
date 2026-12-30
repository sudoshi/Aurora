import { useEffect } from "react";
import { create } from "zustand";

const useTitleStore = create<{ title: string | null }>()(() => ({ title: null }));

export function usePageTitle(): string | null {
  return useTitleStore((s) => s.title);
}

/** Names the current record in the breadcrumb and the browser tab. */
export function useSetPageTitle(title: string | null | undefined): void {
  useEffect(() => {
    useTitleStore.setState({ title: title ?? null });
    return () => useTitleStore.setState({ title: null });
  }, [title]);
}
