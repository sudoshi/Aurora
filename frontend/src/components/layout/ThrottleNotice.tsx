import { useEffect } from "react";
import { useThrottleStore } from "@/stores/throttleStore";

/** Says why a page is still loading while the server limits this account's requests. */
export function ThrottleNotice() {
  const resumesAt = useThrottleStore((s) => s.resumesAt);
  const clear = useThrottleStore((s) => s.clear);

  useEffect(() => {
    if (resumesAt === null) return;
    const timer = window.setTimeout(clear, Math.max(0, resumesAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [resumesAt, clear]);

  if (resumesAt === null) return null;
  return (
    <p role="status" className="live-paused">
      Too many requests in the last minute. Loading continues by itself in less than a minute.
    </p>
  );
}
