import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { useUiStore } from "@/stores/uiStore";
import { useAbbyStore } from "@/stores/abbyStore";
import { useAuthStore } from "@/stores/authStore";
import apiClient from "@/lib/api-client";
import {
  LayoutDashboard,
  Users,
  MessageSquare,
  Shield,
  Settings,
  Sparkles,
  Search,
  FileText,
  HeartPulse,
  Briefcase,
  Calendar,
  CheckCircle2,
  ScanLine,
  Dna,
  Microscope,
  BellRing,
  Cpu,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { QueryErrorState } from "@/components/ui/QueryErrorState";

interface CommandItem {
  id: string;
  label: string;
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
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [searchResults, setSearchResults] = useState<CommandItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const fetchSearchResults = useCallback(
    async (q: string) => {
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
          group: "Search Results",
          icon:
            r.type === "patient"
              ? Users
              : r.type === "clinical"
                ? HeartPulse
                : FileText,
          action: () => navigate(r.url),
          keywords: r.subtitle,
        }));
        setSearchResults(items);
      } catch {
        setSearchResults([]);
        setSearchError(true);
      } finally {
        setSearching(false);
      }
    },
    [navigate],
  );

  const commands = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      { id: "dashboard", label: "Dashboard", group: "Navigation", icon: LayoutDashboard, action: () => navigate("/"), keywords: "home overview" },
      { id: "cases", label: "Cases", group: "Navigation", icon: Briefcase, action: () => navigate("/cases"), keywords: "case tumor board surgical review clinical" },
      { id: "sessions", label: "Sessions", group: "Navigation", icon: Calendar, action: () => navigate("/sessions"), keywords: "session meeting tumor board mdc" },
      { id: "profiles", label: "Patient Profiles", group: "Navigation", icon: Users, action: () => navigate("/profiles"), keywords: "patient person timeline clinical" },
      { id: "rare-disease", label: "Rare Disease Odysseys", group: "Navigation", icon: Microscope, action: () => navigate("/rare-disease"), keywords: "odyssey hpo phenotype phenopacket" },
      { id: "kb-alerts", label: "Reanalysis Alerts", group: "Navigation", icon: BellRing, action: () => navigate("/kb-alerts"), keywords: "clinvar clingen variant alert" },
      { id: "decisions", label: "Decisions", group: "Navigation", icon: CheckCircle2, action: () => navigate("/decisions"), keywords: "decision vote recommendation follow-up" },
      { id: "imaging", label: "Imaging", group: "Navigation", icon: ScanLine, action: () => navigate("/imaging"), keywords: "dicom ohif ct mr scan radiomics" },
      { id: "genomics", label: "Genomics", group: "Navigation", icon: Dna, action: () => navigate("/genomics"), keywords: "vcf maf variant clinvar tumor board" },
      { id: "copilot", label: "AI Copilot", group: "Navigation", icon: Cpu, action: () => navigate("/copilot"), keywords: "trials guidelines drug interactions prognosis" },
      { id: "commons", label: "Commons", group: "Navigation", icon: MessageSquare, action: () => navigate("/commons"), keywords: "discussion chat channels wiki announcements" },
      { id: "settings", label: "Settings", group: "Navigation", icon: Settings, action: () => navigate("/settings"), keywords: "preferences profile notifications security" },
      { id: "ai", label: "Open AI Assistant", group: "Actions", icon: Sparkles, action: () => toggleAbbyPanel(), shortcut: "Ctrl+Shift+A", keywords: "abby chat ai assistant" },
    ];
    if (isAdmin()) {
      base.splice(base.length - 1, 0, {
        id: "admin",
        label: "Admin",
        group: "Navigation",
        icon: Shield,
        action: () => navigate("/admin"),
        keywords: "users roles settings administration health audit",
      });
    }
    return base;
  }, [navigate, toggleAbbyPanel, isAdmin]);

  // Debounced search
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (query.trim().length >= 2) {
      debounceRef.current = setTimeout(() => void fetchSearchResults(query.trim()), 300);
    } else {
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
      : commands;
    return [...navItems, ...searchResults];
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
            placeholder="Type a command or search..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            style={{ borderBottom: "none", paddingLeft: "var(--space-3)" }}
          />
        </div>
        <div style={{ borderTop: "1px solid var(--border-default)" }} />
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
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <span>{item.label}</span>
                      {item.group === "Search Results" && item.keywords && (
                        <span style={{ marginLeft: 8, color: "var(--text-ghost)", fontSize: "var(--text-xs)" }}>
                          {item.keywords}
                        </span>
                      )}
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
