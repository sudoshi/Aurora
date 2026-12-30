import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, LogOut, Moon, Settings, Sun, User } from "lucide-react";
import { useAuthStore } from "@/stores/authStore";
import { useUiStore } from "@/stores/uiStore";
import { useAbbyStore } from "@/stores/abbyStore";
import { useProfileStore } from "@/stores/profileStore";
import { authApi } from "@/features/auth/api/authApi";

export function UserMenu() {
  const { user, logout } = useAuthStore();
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const trigger = useRef<HTMLButtonElement>(null);

  const closeAndFocus = () => {
    setOpen(false);
    trigger.current?.focus();
  };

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
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const handleClickOutside = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAndFocus();
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("focusin", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("focusin", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  const avatarUrl = user?.avatar ? `/storage/${user.avatar}` : null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        ref={trigger}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); }
        }}
        className="btn account-trigger"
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
        <span className="account-name">
          {user?.name}
        </span>
        <ChevronDown size={14} aria-hidden="true" style={{ color: "var(--text-muted)" }} />
      </button>

      {open && (
        <div
          role="menu"
          className="menu"
          aria-label="Account options"
          onKeyDown={(event) => {
            const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'))
              .filter((button) => button.getClientRects().length);
            if (!items.length) return;
            const current = items.findIndex((button) => button === event.target);
            const target = { Home: 0, End: items.length - 1, ArrowDown: (current + 1) % items.length,
              ArrowUp: (current - 1 + items.length) % items.length }[event.key];
            if (target === undefined) return;
            event.preventDefault();
            items[target].focus();
          }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              navigate("/settings");
            }}
            className="menu-item"
          >
            <Settings size={14} />
            Settings
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={toggleTheme}
            className="menu-item"
          >
            {theme === "night" ? <Sun size={14} /> : <Moon size={14} />}
            {theme === "night" ? "Switch to Day" : "Switch to Night"}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={loggingOut}
            onClick={() => void handleLogout()}
            className="menu-item"
          >
            <LogOut size={14} />
            {loggingOut ? "Signing out..." : "Logout"}
          </button>
        </div>
      )}
    </div>
  );
}
