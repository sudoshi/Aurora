import { type HTMLAttributes } from "react";
import { FlaskConical } from "lucide-react";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import { cn } from "@/lib/utils";

export const SYNTHETIC_BETA_LABEL = "Synthetic beta \u00b7 No real patient data";

export interface SyntheticBetaNoticeProps
  extends HTMLAttributes<HTMLDivElement> {
  /**
   * "shell" renders an always-visible slim bar inside the authenticated app shell.
   * "auth" renders a compact pill inside the auth form panel on all auth screens.
   */
  variant?: "shell" | "auth";
}

/**
 * Opt-in environment indicator rendered exclusively when
 * `VITE_SYNTHETIC_BETA=true`.
 */
export function SyntheticBetaNotice({
  className,
  variant = "shell",
  ...props
}: SyntheticBetaNoticeProps) {
  if (!isSyntheticBeta()) {
    return null;
  }

  return (
    <div
      role="note"
      aria-label="Synthetic beta environment notice"
      data-testid="synthetic-beta-notice"
      className={cn(
        "flex items-center justify-center gap-1.5 text-xs font-medium text-amber-200",
        variant === "shell"
          ? "w-full shrink-0 border-b border-amber-500/30 bg-amber-500/15 px-3 py-1 text-center"
          : "mb-4 rounded-full border border-amber-500/35 bg-amber-500/15 px-3 py-1 text-center",
        className,
      )}
      {...props}
    >
      <FlaskConical size={13} aria-hidden="true" className="shrink-0 text-amber-300" />
      <span>{SYNTHETIC_BETA_LABEL}</span>
    </div>
  );
}
