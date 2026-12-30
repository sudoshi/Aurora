import { useEffect, useLayoutEffect, useRef, useState, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { useUiStore } from "@/stores/uiStore";
import { useAbbyStore } from "@/stores/abbyStore";
import { useWorkspaceNavigation } from "@/config/useWorkspaceNavigation";
import apiClient from "@/lib/api-client";
import { BookOpen, FileText, HeartPulse, Search, Sparkles, Sun, Users, X, type LucideIcon } from "lucide-react";
import { settingsItem } from "@/config/navigation";
import type { HandbookPage } from "@/features/handbook/content";
import { useModalFocus } from "@/hooks/useModalFocus";
import { QueryErrorState } from "@/components/ui/QueryErrorState";

interface CommandItem {
  id: string;
  label: string;
  hint?: string;
  group: string;
  icon: LucideIcon;
  action: () => void;
  shortcut?: string;
  keywords?: string;
}

export function CommandPalette() {
  const open = useUiStore((s) => s.commandPaletteOpen);
  const setOpen = useUiStore((s) => s.setCommandPaletteOpen);
  return open ? <SearchDialog close={() => setOpen(false)} /> : null;
}

// Mount a fresh search on each open. Neither query nor results survive closing.
function SearchDialog({ close }: { close: () => void }) {
  const navigate = useNavigate();
  const dialog = useRef<HTMLDivElement>(null);
  const toggleAbbyPanel = useAbbyStore((s) => s.togglePanel);
  const { groups: navigation } = useWorkspaceNavigation();
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  useModalFocus(dialog, true, close, inputRef);
  const [selection, setSelection] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<CommandItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const request = useRef<AbortController | null>(null);
  const activeOption = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  // Invalidate on the keystroke itself, including a query changed A → B → A.
  const changeQuery = (text: string) => {
    request.current?.abort();
    setQuery(text);
    setSelection(null);
    setSearchResults([]);
    setSearchError(false);
    setSearching(text.trim().length >= 2);
    if (list.current) list.current.scrollTop = 0;
  };

  const fetchSearchResults = useCallback(
    async (q: string, signal: AbortSignal) => {
      setSearching(true);
      setSearchError(false);
      try {
        const res = await apiClient.get<{
          data: {
            results: Array<{
              type: string;
              id: string;
              title: string;
              subtitle: string;
              url: string;
            }>;
          };
        }>("/search", { params: { q, limit: 8 }, signal });
        const items: CommandItem[] = (res.data.data?.results ?? []).map((r) => ({
          id: `search-${r.type}-${r.id}`,
          label: r.title,
          group: "Records",
          icon:
            r.type === "patient"
              ? Users
              : r.type === "clinical"
                ? HeartPulse
                : FileText,
          action: () => navigate(r.url),
          hint: `${r.subtitle} · Aurora ID ${r.id}`,
        }));
        if (!signal.aborted) setSearchResults(items);
      } catch {
        if (signal.aborted) return;
        setSearchResults([]);
        setSearchError(true);
      } finally {
        if (!signal.aborted) setSearching(false);
      }
    },
    [navigate],
  );

  // The handbook text is large, so it loads with the first opening of the palette.
  const [handbookPages, setHandbookPages] = useState<HandbookPage[]>([]);
  useEffect(() => {
    let current = true;
    import("@/features/handbook/content").then((m) => { if (current) setHandbookPages(m.handbookPages); }, () => undefined);
    return () => { current = false; };
  }, []);

  const commands = useMemo<CommandItem[]>(() => {
    const destinations = navigation
      .flatMap((group) => group.items
        .map((item): CommandItem => ({
          id: item.path, label: item.label, hint: item.hint, group: group.label, icon: item.icon,
          action: () => navigate(item.path), keywords: `${item.hint} ${item.keywords ?? ""}`,
        })));
    const pages = handbookPages.map((page): CommandItem => ({
      id: `handbook-${page.id}`, label: page.title, hint: page.summary, group: "Handbook", icon: BookOpen,
      action: () => navigate(`/handbook/${page.id}`), keywords: page.summary,
    }));
    return [
      ...destinations,
      { id: "settings", label: settingsItem.label, hint: settingsItem.hint, group: "Actions", icon: settingsItem.icon, action: () => navigate("/settings"), keywords: settingsItem.keywords },
      { id: "theme", label: "Switch between Night and Day", group: "Actions", icon: Sun, action: toggleTheme, keywords: "theme dark light" },
      { id: "ai", label: "Ask Abby", group: "Actions", icon: Sparkles, action: () => toggleAbbyPanel(), shortcut: "Ctrl+Shift+A", keywords: "abby chat ai assistant" },
      ...pages,
    ];
  }, [navigate, toggleAbbyPanel, toggleTheme, navigation, handbookPages]);

  useEffect(() => {
    if (query.trim().length < 2) return;
    const controller = new AbortController();
    request.current = controller;
    const timer = window.setTimeout(() => void fetchSearchResults(query.trim(), controller.signal), 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, fetchSearchResults]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    const navItems = q
      ? commands.filter(
          (c) =>
            c.label.toLowerCase().includes(q) ||
            c.keywords?.toLowerCase().includes(q) ||
            c.group.toLowerCase().includes(q),
        )
      : commands.filter((c) => c.group !== "Handbook");
    return [...searchResults, ...navItems];
  }, [commands, query, searchResults]);

  // Group filtered results
  const groups = useMemo(() => {
    const map = new Map<string, CommandItem[]>();
    for (const item of filtered) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return map;
  }, [filtered]);

  // Keep a deliberate choice stable when async results are inserted above it.
  const selectedIndex = selection === null
    ? (filtered.length && !searching ? 0 : -1)
    : filtered.findIndex((item) => item.id === selection);

  useLayoutEffect(() => {
    if (selection !== null) activeOption.current?.scrollIntoView?.({ block: "nearest" });
  }, [selection, selectedIndex]);

  const activate = (item: CommandItem) => {
    close();
    item.action();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const direction = e.key === "ArrowDown" ? 1 : -1;
      const index = Math.max(0, Math.min(filtered.length - 1, selectedIndex + direction));
      setSelection(filtered[index]?.id ?? null);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filtered[selectedIndex]) activate(filtered[selectedIndex]);
    }
  };

  let flatIndex = 0;

  return createPortal(
    <>
      <div className="command-palette-backdrop" onClick={close} />
      <div className="command-palette neo-surface" role="dialog" aria-modal="true" aria-label="Command palette" ref={dialog} tabIndex={-1}>
        <div className="command-search">
          <label className="search-bar">
            <Search size={18} aria-hidden="true" />
            <input
              ref={inputRef}
              role="combobox"
              aria-label="Search patients, cases, sessions and pages"
              aria-expanded="true"
              aria-autocomplete="list"
              aria-controls="command-options"
              aria-activedescendant={selectedIndex >= 0 ? `command-option-${selectedIndex}` : undefined}
              autoComplete="off"
              placeholder="Find a patient, case, session, page or method"
              value={query}
              onChange={(e) => changeQuery(e.target.value)}
              onKeyDown={handleKeyDown}
            />
          </label>
          <button type="button" className="btn btn-icon" aria-label="Close search" onClick={close}><X size={17} /></button>
        </div>
        {searchError && (
          <QueryErrorState
            compact
            message="Live search is temporarily unavailable. Navigation commands remain available."
            onRetry={() => { if (request.current) void fetchSearchResults(query.trim(), request.current.signal); }}
            isRetrying={searching}
          />
        )}
        <div role="status" className={searching || (!filtered.length && !searchError) ? "command-status" : "sr-only"}>
          {searching ? "Searching records…" : !filtered.length && !searchError ? "No results found" : `${filtered.length} results`}
        </div>
        <div className="command-palette-list neo-well" id="command-options" ref={list} role="listbox" aria-label="Commands and search results">
          {Array.from(groups.entries()).map(([group, items]) => (
            <div key={group} role="group" aria-label={group}>
              <div className="command-palette-group" aria-hidden="true">{group}</div>
              {items.map((item) => {
                const idx = flatIndex++;
                const selected = selectedIndex === idx;
                return (
                  <div
                    key={item.id}
                    id={`command-option-${idx}`}
                    ref={selected ? activeOption : undefined}
                    role="option"
                    aria-selected={selected}
                    className="command-palette-item"
                    onClick={() => activate(item)}
                    onMouseDown={(event) => event.preventDefault()}
                  >
                    <item.icon size={17} aria-hidden="true" />
                    <div className="row-main">
                      <span className="row-title">{item.label}</span>
                      {item.hint && <span className="row-meta">{item.hint}</span>}
                    </div>
                    {item.shortcut && <span className="command-shortcut">{item.shortcut}</span>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="command-keys" aria-hidden="true">
          <span><kbd>↑</kbd> <kbd>↓</kbd> Choose</span><span><kbd>Enter</kbd> Open</span><span><kbd>Esc</kbd> Close</span>
        </div>
      </div>
    </>,
    document.body,
  );
}
