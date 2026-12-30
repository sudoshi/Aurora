import { useEffect, useState } from "react";
import { Clock3, Radio, RefreshCw } from "lucide-react";
import type { RealtimeStatus } from "@/lib/echo";
import { ResearchUseOnlyNotice } from "@/components/ui/ResearchUseOnlyNotice";

const statusText: Record<RealtimeStatus, string> = {
  connected: "Live updates",
  connecting: "Connecting",
  disabled: "Periodic updates",
  disconnected: "Live updates paused. Reconnecting…",
  unavailable: "Live updates paused. Reconnecting…",
};

const clock = new Intl.DateTimeFormat(undefined, {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
});

export function WorkspaceStatus({ realtimeStatus }: { realtimeStatus: RealtimeStatus }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: number;
    const tick = () => {
      window.clearTimeout(timer);
      setNow(new Date());
      timer = window.setTimeout(tick, 60_000 - Date.now() % 60_000);
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const Icon = realtimeStatus === "connected" ? Radio : RefreshCw;
  return (
    <footer className="workspace-status neo-surface">
      <span role="status" className="connection" data-status={realtimeStatus}>
        <Icon size={15} aria-hidden="true" />{statusText[realtimeStatus]}
      </span>
      <ResearchUseOnlyNotice />
      <time dateTime={now.toISOString()}><Clock3 size={14} aria-hidden="true" />{clock.format(now)}</time>
    </footer>
  );
}
