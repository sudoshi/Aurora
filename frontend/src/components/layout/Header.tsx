import { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate, Link, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/authStore";
import { useUiStore } from "@/stores/uiStore";
import { useAbbyStore } from "@/stores/abbyStore";
import { useProfileStore } from "@/stores/profileStore";
import { authApi } from "@/features/auth/api/authApi";
import { LogOut, User, Search, Sparkles, Settings, ChevronDown, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { navGroups, type NavGroup, type NavItem } from "@/config/navigation";
import { NotificationBell } from "@/features/commons/components/sidebar/NotificationBell";
import { AboutAbbyModal } from "./AboutAbbyModal";

function isPathActive(pathname: string, itemPath: string): boolean {
  const cleanTarget = itemPath.split("?")[0];
  if (cleanTarget === "/" || cleanTarget === "/admin") {
    return pathname === cleanTarget;
  }
  if (cleanTarget === "/rare-disease" && pathname.startsWith("/odysseys")) {
    return true;
  }
  return pathname === cleanTarget || pathname.startsWith(`${cleanTarget}/`);
}

function UserDropdown() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setOpen(false);
    try {
      await authApi.logout();
    } catch {
      // Offline or already revoked — still clear all client-side user and clinical caches below.
    } finally {
      queryClient.clear();
      useAbbyStore.getState().clearMessages();
      useAbbyStore.getState().setConversationList([]);
      useAbbyStore.getState().setPanelOpen(false);
      useProfileStore.getState().clearRecentProfiles();
      useUiStore.getState().setCommandPaletteOpen(false);
      try {
        localStorage.removeItem("aurora-abby");
        localStorage.removeItem("aurora-recent-profiles");
      } catch {
        // Ignore restricted storage environments.
      }
      logout();
      setLoggingOut(false);
      navigate("/login", { replace: true });
    }
  };

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  const avatarUrl = user?.avatar ? `/storage/${user.avatar}` : null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="btn btn-ghost btn-sm"
        style={{ gap: "var(--space-1)" }}
        aria-label={user?.name ? `${user.name} account menu` : "Account menu"}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt=""
            aria-hidden="true"
            className="w-6 h-6 rounded-full object-cover"
          />
        ) : (
          <User size={16} aria-hidden="true" />
        )}
        <span className="hidden sm:inline" style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)" }}>
          {user?.name}
        </span>
        <ChevronDown size={14} aria-hidden="true" style={{ color: "var(--text-muted)" }} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1 w-48 rounded-lg shadow-xl z-50 py-1 border border-[var(--border-default)] bg-[var(--surface-raised)]"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              navigate("/settings");
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-overlay)] hover:text-[var(--text-primary)] transition-colors"
          >
            <Settings size={14} />
            Settings
          </button>
          <div className="my-1 border-t border-[var(--border-default)]" />
          <button
            type="button"
            role="menuitem"
            disabled={loggingOut}
            onClick={() => void handleLogout()}
            className="flex w-full items-center gap-2 px-3 py-2 text-sm text-[var(--critical)] hover:bg-[var(--surface-overlay)] transition-colors disabled:opacity-50"
          >
            <LogOut size={14} />
            {loggingOut ? "Signing out..." : "Logout"}
          </button>
        </div>
      )}
    </div>
  );
}

function NavDropdown({
  group,
  items,
  isActive,
}: {
  group: NavGroup;
  items: NavItem[];
  isActive: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const location = useLocation();

  useEffect(() => { setOpen(false); }, [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open]);

  const handleEnter = useCallback(() => {
    clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setOpen(true), 100);
  }, []);

  const handleLeave = useCallback(() => {
    clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setOpen(false), 150);
  }, []);

  return (
    <div
      ref={ref}
      className="topnav-group"
      onPointerEnter={(e) => { if (e.pointerType !== "touch") handleEnter(); }}
      onPointerLeave={(e) => { if (e.pointerType !== "touch") handleLeave(); }}
    >
      <button
        type="button"
        className={cn("topnav-label", isActive && "active")}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        {group.label}
        <ChevronDown size={14} className={cn("topnav-chevron", open && "open")} />
      </button>

      {open && items.length > 0 && (
        <div className="topnav-dropdown" role="menu" aria-label={group.label}>
          {items.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className={cn(
                "topnav-dropdown-item",
                isPathActive(location.pathname, item.path) && "active",
              )}
              role="menuitem"
              onClick={() => setOpen(false)}
            >
              <item.icon size={16} />
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function Header() {
  const { user, isAuthenticated, isAdmin, isSuperAdmin } = useAuthStore();
  const { setCommandPaletteOpen } = useUiStore();
  const togglePanel = useAbbyStore((s) => s.togglePanel);
  const [aboutAbbyOpen, setAboutAbbyOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileNavOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileNavOpen]);

  const filterItems = (items: NavItem[] | undefined): NavItem[] =>
    (items ?? []).filter((item) => {
      if (item.superAdminOnly) return isSuperAdmin();
      if (item.adminOnly) return isAdmin();
      return true;
    });

  const isGroupActive = (group: NavGroup): boolean => {
    if (group.path) {
      return isPathActive(location.pathname, group.path);
    }
    return filterItems(group.items).some((item) =>
      isPathActive(location.pathname, item.path),
    );
  };

  const visibleGroups = navGroups.filter((g) => {
    if (g.adminOnly) return isAdmin();
    return true;
  });

  return (
    <>
      <header className="app-topbar">
        {/* Left: Mobile menu button + Brand */}
        <div className="flex items-center gap-2">
          {isAuthenticated && (
            <button
              type="button"
              className="btn btn-ghost btn-icon btn-sm md:hidden"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          )}
          <Link to="/" className="topbar-brand">
            <img src="/image/aurora.svg" alt="" aria-hidden="true" className="w-8 h-8 shrink-0" />
            <span className="topbar-brand-name">Aurora</span>
          </Link>
        </div>

        {/* Center: Desktop Navigation */}
        {isAuthenticated && (
          <nav className="topnav-inline" aria-label="Main navigation">
            {visibleGroups.map((group) =>
              group.path ? (
                <Link
                  key={group.label}
                  to={group.path}
                  className={cn("topnav-label", isGroupActive(group) && "active")}
                >
                  {group.label}
                </Link>
              ) : (
                <NavDropdown
                  key={group.label}
                  group={group}
                  items={filterItems(group.items)}
                  isActive={isGroupActive(group)}
                />
              ),
            )}
          </nav>
        )}

        {/* Right: Search + actions */}
        <div className="topbar-actions">
          {isAuthenticated && user ? (
            <>
              <button
                type="button"
                className="search-bar"
                onClick={() => setCommandPaletteOpen(true)}
                style={{ maxWidth: 220, cursor: "pointer" }}
                aria-label="Search Ctrl K — Open search and command palette"
                aria-keyshortcuts="Control+k"
              >
                <Search size={16} className="search-icon" aria-hidden="true" />
                <span className="hidden sm:inline" style={{ color: "var(--text-muted)", fontSize: "var(--text-sm)" }}>
                  Search
                </span>{" "}
                <span className="search-shortcut hidden sm:inline" aria-hidden="true">
                  Ctrl K
                </span>
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm hidden lg:inline-flex"
                onClick={() => setAboutAbbyOpen(true)}
                style={{
                  color: "var(--primary)",
                  fontWeight: 600,
                  fontSize: "var(--text-sm)",
                  gap: "var(--space-1)",
                }}
                aria-label="About Abby"
                title="About Abby"
              >
                About Abby
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                onClick={togglePanel}
                aria-label="AI Assistant"
                title="AI Assistant (Ctrl+Shift+A)"
              >
                <Sparkles size={18} />
              </button>

              <AboutAbbyModal
                open={aboutAbbyOpen}
                onClose={() => setAboutAbbyOpen(false)}
              />

              <NotificationBell align="right" />

              <UserDropdown />
            </>
          ) : (
            <Link to="/login" className="btn btn-primary btn-sm">
              Login
            </Link>
          )}
        </div>
      </header>

      {/* Mobile Navigation Drawer (<= 768px) */}
      {isAuthenticated && mobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <nav
            aria-label="Mobile navigation"
            className="fixed top-[56px] left-0 bottom-0 w-72 max-w-[85vw] overflow-y-auto border-r border-[var(--border-default)] bg-[var(--surface-raised)] p-4 space-y-4 shadow-xl"
          >
            {visibleGroups.map((group) =>
              group.path ? (
                <Link
                  key={group.label}
                  to={group.path}
                  onClick={() => setMobileNavOpen(false)}
                  className={cn(
                    "block rounded-md px-3 py-2 text-sm font-medium transition-colors",
                    isGroupActive(group)
                      ? "bg-[var(--primary-bg)] text-[var(--primary)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-overlay)] hover:text-[var(--text-primary)]",
                  )}
                >
                  {group.label}
                </Link>
              ) : (
                <div key={group.label} className="space-y-1">
                  <div className="px-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {group.label}
                  </div>
                  {filterItems(group.items).map((item) => (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setMobileNavOpen(false)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors",
                        isPathActive(location.pathname, item.path)
                          ? "bg-[var(--primary-bg)] text-[var(--primary)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--surface-overlay)] hover:text-[var(--text-primary)]",
                      )}
                    >
                      <item.icon size={16} />
                      <span>{item.label}</span>
                    </Link>
                  ))}
                </div>
              ),
            )}
          </nav>
        </div>
      )}
    </>
  );
}
