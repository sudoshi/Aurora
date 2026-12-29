import { useEffect } from "react";
import { Outlet } from "react-router-dom";
import { Header } from "@/components/layout/Header";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { AbbyPanel } from "@/components/layout/AbbyPanel";
import ChangePasswordModal from "@/features/auth/components/ChangePasswordModal";
import { ResearchUseOnlyNotice } from "@/components/ui/ResearchUseOnlyNotice";
import { SyntheticBetaNotice } from "@/components/ui/SyntheticBetaNotice";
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
    <div className="app-shell">
      {user?.must_change_password && <ChangePasswordModal />}
      <Header />
      <SyntheticBetaNotice variant="shell" />
      <div className="app-body">
        <div className="app-content">
          <main
            className="content-main"
            tabIndex={0}
            aria-label="Main content"
          >
            <Outlet />
          </main>
        </div>
      </div>
      <ResearchUseOnlyNotice />
      {degraded && (
        <div
          role="status"
          className="fixed bottom-10 right-3 z-50 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-300 ring-1 ring-amber-500/30"
        >
          Reconnecting… live updates paused
        </div>
      )}
      <ToastContainer />
      <CommandPalette />
      <AbbyPanel />
    </div>
  );
}

export default function DashboardLayout() {
  const user = useAuthStore((s) => s.user);

  // In synthetic beta, gate newly assigned accounts that must change their
  // password before mounting protected shell queries, effects, or Reverb.
  if (isSyntheticBeta() && user?.must_change_password) {
    return (
      <div className="app-shell">
        <SyntheticBetaNotice
          variant="shell"
          className="fixed top-0 left-0 right-0"
          style={{ zIndex: 1100 }}
        />
        <ChangePasswordModal />
      </div>
    );
  }

  return <AuthenticatedDashboardShell />;
}
