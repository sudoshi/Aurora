import { Suspense, useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { PageLoader } from "@/components/layout/PageLoader";
import { Header } from "@/components/layout/Header";
import { Sidebar } from "@/components/layout/Sidebar";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { AbbyPanel } from "@/components/layout/AbbyPanel";
import ChangePasswordModal from "@/features/auth/components/ChangePasswordModal";
import { ResearchUseOnlyNotice } from "@/components/ui/ResearchUseOnlyNotice";
import { SyntheticBetaNotice } from "@/components/ui/SyntheticBetaNotice";
import { ThrottleNotice } from "@/components/layout/ThrottleNotice";
import { ToastContainer } from "@/components/ui/Toast";
import { useNotificationListener } from "@/features/commons/hooks/useNotificationListener";
import { useGlobalPresence } from "@/features/commons/hooks/usePresence";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import { useRealtimeConnection } from "@/lib/useRealtime";
import { useAuthStore } from "@/stores/authStore";
import { useUiStore } from "@/stores/uiStore";
import { useAbbyStore } from "@/stores/abbyStore";

function AuthenticatedDashboardShell() {
  const user = useAuthStore((s) => s.user);
  const navCollapsed = useUiStore((s) => s.navCollapsed);
  // A new area starts at the top; moving between records keeps the scroll container.
  const section = useLocation().pathname.split("/")[1];
  const toggleCommandPalette = useUiStore((s) => s.toggleCommandPalette);
  const toggleAbbyPanel = useAbbyStore((s) => s.togglePanel);

  // Bring the realtime connection up for the whole authenticated session,
  // register global presence, and listen for notifications app-wide.
  const realtimeStatus = useRealtimeConnection();
  useGlobalPresence();
  useNotificationListener();

  // Global keyboard shortcuts advertised in Header & CommandPalette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;

      if (e.key.toLowerCase() === "k" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        toggleCommandPalette();
        return;
      }

      if (e.shiftKey && e.key.toLowerCase() === "a" && !e.altKey) {
        e.preventDefault();
        toggleAbbyPanel();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleCommandPalette, toggleAbbyPanel]);

  const degraded =
    realtimeStatus === "disconnected" || realtimeStatus === "unavailable";

  return (
    <div className="app-shell" data-nav={navCollapsed ? "collapsed" : "open"}>
      <a href="#main" className="skip-link">Skip to main content</a>
      {user?.must_change_password && <ChangePasswordModal />}
      <Sidebar />
      <div className="app-main">
        <Header />
        <main id="main" key={section} className="content-main" tabIndex={0} aria-label="Main content">
          <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
        </main>
        {/* In the page flow, so it never covers a control. */}
        {degraded && <p role="status" className="live-paused">Reconnecting. Live updates are paused.</p>}
        <ThrottleNotice />
        <ResearchUseOnlyNotice />
      </div>
      <AbbyPanel />
      <ToastContainer />
      <CommandPalette />
    </div>
  );
}

export default function DashboardLayout() {
  const user = useAuthStore((s) => s.user);

  // In synthetic beta, gate newly assigned accounts that must change their
  // password before mounting protected shell queries, effects, or Reverb.
  if (isSyntheticBeta() && user?.must_change_password) {
    return (
      <div>
        <SyntheticBetaNotice
          variant="shell"
          className="fixed top-3 left-1/2 -translate-x-1/2"
          style={{ zIndex: 1100, background: "var(--surface-base)" }}
        />
        <ChangePasswordModal />
      </div>
    );
  }

  return <AuthenticatedDashboardShell />;
}
