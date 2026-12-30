import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { useUiStore } from "@/stores/uiStore";
import { useAbbyStore } from "@/stores/abbyStore";
import { useAuthStore } from "@/stores/authStore";
import apiClient from "@/lib/api-client";
import { BookOpen, FileText, HeartPulse, Search, Sparkles, Sun, Users, type LucideIcon } from "lucide-react";
import { navGroups, settingsItem } from "@/config/navigation";
import type { HandbookPage } from "@/features/handbook/content";
import { cn } from "@/lib/utils";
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
  const navigate = useNavigate();
  const { commandPaletteOpen, setCommandPaletteOpen } = useUiStore();
  const toggleAbbyPanel = useAbbyStore((s) => s.togglePanel);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const isSuperAdmin = useAuthStore((s) => s.isSuperAdmin);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [searchResults, setSearchResults] = useState<CommandItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const latestSearch = useRef("");

  const fetchSearchResults = useCallback(
    async (q: string) => {
      latestSearch.current = q;
      if (q.length < 2) {
        setSearchResults([]);
        setSearchError(false);
        return;
      }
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
        }>("/search", { params: { q, limit: 8 } });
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
          hint: r.subtitle,
        }));
        if (latestSearch.current === q) setSearchResults(items);
      } catch {
        if (latestSearch.current !== q) return;
        setSearchResults([]);
        setSearchError(true);
      } finally {
        if (latestSearch.current === q) setSearching(false);
      }
    },
    [navigate],
  );

  // The handbook text is large, so it loads with the first opening of the palette.
  const [handbookPages, setHandbookPages] = useState<HandbookPage[]>([]);
  useEffect(() => {
    if (!commandPaletteOpen) return;
    let current = true;
    import("@/features/handbook/content").then((m) => { if (current) setHandbookPages(m.handbookPages); }, () => undefined);
    return () => { current = false; };
  }, [commandPaletteOpen]);

  const commands = useMemo<CommandItem[]>(() => {
    const destinations = navGroups
      .filter((group) => !group.adminOnly || isAdmin())
      .flatMap((group) => group.items
        .filter((item) => !item.superAdminOnly || isSuperAdmin())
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
  }, [navigate, toggleAbbyPanel, toggleTheme, isAdmin, isSuperAdmin, handbookPages]);

  // Debounced search
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (query.trim().length >= 2) {
      debounceRef.current = setTimeout(() => void fetchSearchResults(query.trim()), 300);
    } else {
      latestSearch.current = "";
      setSearching(false);
      setSearchResults([]);
      setSearchError(false);
    }
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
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

  // Reset on open
  useEffect(() => {
    if (commandPaletteOpen) {
      setQuery("");
      setSelectedIndex(0);
      setSearchError(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [commandPaletteOpen]);

  // Clamp selected index
  useEffect(() => {
    if (selectedIndex >= filtered.length) setSelectedIndex(Math.max(0, filtered.length - 1));
  }, [filtered.length, selectedIndex]);

  const runSelected = () => {
    const item = filtered[selectedIndex];
    if (item) {
      item.action();
      setCommandPaletteOpen(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      runSelected();
    } else if (e.key === "Escape") {
      setCommandPaletteOpen(false);
    }
  };

  if (!commandPaletteOpen) return null;

  let flatIndex = 0;

  return createPortal(
    <>
      <div
        className="command-palette-backdrop"
        onClick={() => setCommandPaletteOpen(false)}
      />
      <div className="command-palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="flex items-center" style={{ padding: "0 var(--space-4)" }}>
          <Search size={18} style={{ color: "var(--text-ghost)", flexShrink: 0 }} />
          <input
            ref={inputRef}
            className="command-palette-input"
            placeholder="Find a patient, case, session, page or method"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            style={{ borderBottom: "none", paddingLeft: "var(--space-3)" }}
          />
        </div>
        <div className="command-palette-list" role="listbox" aria-label="Commands and search results">
          {searchError && query.trim().length >= 2 && (
            <div className="p-2">
              <QueryErrorState
                key={query.trim()}
                compact
                message="Live search is temporarily unavailable. Navigation commands remain available."
                onRetry={() => void fetchSearchResults(query.trim())}
                isRetrying={searching}
              />
            </div>
          )}
          {searching && filtered.length > 0 && (
            <div className="px-4 py-1.5 text-xs text-[var(--text-muted)]" role="status">
              Searching records...
            </div>
          )}
          {filtered.length === 0 && !searchError && (
            <div style={{ padding: "var(--space-6)", textAlign: "center", color: "var(--text-muted)", fontSize: "var(--text-sm)" }}>
              {searching ? "Searching..." : "No results found"}
            </div>
          )}
          {Array.from(groups.entries()).map(([group, items]) => (
            <div key={group}>
              <div className="command-palette-group">{group}</div>
              {items.map((item) => {
                const idx = flatIndex++;
                return (
                  <div
                    key={item.id}
                    role="option"
                    aria-selected={selectedIndex === idx}
                    className={cn("command-palette-item")}
                    data-selected={selectedIndex === idx ? "true" : undefined}
                    onClick={() => {
                      item.action();
                      setCommandPaletteOpen(false);
                    }}
                    onMouseEnter={() => setSelectedIndex(idx)}
                  >
                    <item.icon size={16} />
                    <div className="min-w-0 flex-1 truncate">
                      <span>{item.label}</span>
                      {item.hint && <span className="ml-2 text-sm text-[var(--text-muted)]">{item.hint}</span>}
                    </div>
                    {item.shortcut && (
                      <span className="command-shortcut">{item.shortcut}</span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </>,
    document.body,
  );
}
