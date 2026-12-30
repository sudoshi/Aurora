import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { PanelLeftClose, PanelLeftOpen, Search, X } from "lucide-react";
import { isNavItemActive, navGroups, settingsItem, type NavCount, type NavItem } from "@/config/navigation";
import { useWorkspaceOverview } from "@/features/workspace/api";
import { useAuthStore } from "@/stores/authStore";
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
    <Link to={item.path} className="nav-item" title={item.hint} aria-current={isNavItemActive(pathname, item) ? "page" : undefined}>
      <item.icon size={17} aria-hidden="true" />
      <span>{item.label}</span>
      {item.count && count ? (
        <span className="nav-count">{count}<span className="sr-only"> {COUNT_LABEL[item.count]}</span></span>
      ) : null}
    </Link>
  );
}

export function Sidebar() {
  const { pathname } = useLocation();
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const isSuperAdmin = useAuthStore((s) => s.isSuperAdmin);
  const { navCollapsed, toggleNavCollapsed, mobileNavOpen, setMobileNavOpen, setCommandPaletteOpen } = useUiStore();
  const counts = useNavCounts();
  const ref = useRef<HTMLElement>(null);

  useEffect(() => { setMobileNavOpen(false); }, [pathname, setMobileNavOpen]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("a, button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileNavOpen(false);
      if (e.key !== "Tab" || !ref.current) return;
      // Hidden controls have no client rects, so they never become an edge of the loop.
      const stops = [...ref.current.querySelectorAll<HTMLElement>("a, button")].filter((el) => el.getClientRects().length > 0);
      const [first, last] = [stops[0], stops[stops.length - 1]];
      const active = document.activeElement;
      if (!first || !last) return;
      if (e.shiftKey ? active === first : active === last || !ref.current.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [mobileNavOpen, setMobileNavOpen]);

  const groups = navGroups
    .filter((group) => !group.adminOnly || isAdmin())
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.superAdminOnly || isSuperAdmin()) }));

  return (
    <>
      {mobileNavOpen && <div className="drawer-backdrop mobile-only" onClick={() => setMobileNavOpen(false)} />}
      <nav ref={ref} className="nav" aria-label="Main navigation" data-open={mobileNavOpen}>
        <div className="flex items-center">
          <Link to="/" className="nav-brand flex-1" aria-label="Aurora home">
            <img src="/image/aurora.svg" alt="" />
            <span>Aurora</span>
          </Link>
          <button type="button" className="btn btn-ghost btn-icon btn-sm mobile-only mr-2" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation menu">
            <X size={18} />
          </button>
        </div>
        <button type="button" className="nav-search" onClick={() => setCommandPaletteOpen(true)} aria-label={navCollapsed ? "Search" : undefined} aria-keyshortcuts="Control+k">
          <Search size={16} aria-hidden="true" />
          <span>Search</span>
          <kbd aria-hidden="true">Ctrl K</kbd>
        </button>
        <div className="nav-scroll">
          {groups.map((group) => (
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
          <button type="button" className="nav-item desktop-only w-full" onClick={toggleNavCollapsed} aria-label={navCollapsed ? "Expand navigation" : "Collapse navigation"}>
            {navCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            <span>Collapse</span>
          </button>
        </div>
      </nav>
    </>
  );
}
