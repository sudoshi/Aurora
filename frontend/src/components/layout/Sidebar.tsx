import { useLayoutEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { isNavItemActive, settingsItem, type NavCount, type NavItem } from "@/config/navigation";
import { useWorkspaceOverview } from "@/features/workspace/api";
import { useWorkspaceNavigation } from "@/config/useWorkspaceNavigation";
import { useUiStore } from "@/stores/uiStore";

const COUNT_LABEL: Record<NavCount, string> = {
  sessions: "upcoming", votes: "waiting for your vote", alerts: "new", odysseys: "open",
};

function useNavCounts(): Partial<Record<NavCount, number>> {
  const counts = useWorkspaceOverview().data?.counts;
  if (!counts) return {};
  return { sessions: counts.upcoming_sessions, votes: counts.needs_my_vote, alerts: counts.new_alerts, odysseys: counts.open_odysseys };
}

function SidebarLink({ item, count }: { item: NavItem; count?: number }) {
  const { pathname } = useLocation();
  return (
    <Link to={item.path} className="nav-item" title={`${item.label} — ${item.hint}`}
      aria-current={isNavItemActive(pathname, item) ? "page" : undefined}>
      <span className="nav-glyph"><item.icon size={16} aria-hidden="true" /></span>
      <span className="nav-label">{item.label}</span>{" "}
      {item.count && count ? (
        <span className="nav-count" data-count={item.count}>{count}{" "}<span className="sr-only">{COUNT_LABEL[item.count]}</span></span>
      ) : null}
    </Link>
  );
}

export function Sidebar() {
  const { groups: navigation } = useWorkspaceNavigation();
  const { navCollapsed, toggleNavCollapsed } = useUiStore();
  const counts = useNavCounts();
  const { pathname } = useLocation();
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const rail = scroll.current;
    if (!rail) return;
    const reveal = () => {
      // scrollIntoView would also move the browser's starting point for
      // keyboard navigation past the skip link on the first page load.
      const item = rail.querySelector<HTMLElement>('[aria-current="page"]');
      if (!item) return;
      const entry = item.getBoundingClientRect();
      const bounds = rail.getBoundingClientRect();
      if (entry.top < bounds.top + 5) rail.scrollTop += entry.top - bounds.top - 5;
      else if (entry.bottom > bounds.bottom - 5) rail.scrollTop += entry.bottom - bounds.bottom + 5;
    };
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reveal);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [pathname, navCollapsed]);

  return (
    <nav id="workspace-navigation" className="nav neo-surface" aria-label="Main navigation">
      <div className="nav-head">
        <span className="nav-label">Workspace</span>
        <button type="button" className="btn btn-icon btn-sm" onClick={toggleNavCollapsed}
          aria-label={navCollapsed ? "Expand navigation" : "Collapse navigation"} title={navCollapsed ? "Expand navigation" : "Collapse navigation"}>
          {navCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>
      <div className="nav-scroll" ref={scroll}>
        {navigation.map((group) => (
          <div key={group.label} className="nav-group" role="group" aria-label={group.label}>
            <span className="nav-group-label" aria-hidden="true">{group.label}</span>
            {group.items.map((item) => (
              <SidebarLink key={item.path} item={item} count={item.count && counts[item.count]} />
            ))}
          </div>
        ))}
      </div>
      <div className="nav-foot">
        <SidebarLink item={settingsItem} />
      </div>
    </nav>
  );
}
