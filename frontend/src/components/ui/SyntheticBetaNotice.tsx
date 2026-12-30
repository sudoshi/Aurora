import { type HTMLAttributes } from "react";
import { FlaskConical } from "lucide-react";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import { cn } from "@/lib/utils";

export const SYNTHETIC_BETA_LABEL = "Synthetic beta \u00b7 No real patient data";

export interface SyntheticBetaNoticeProps
  extends HTMLAttributes<HTMLDivElement> {
  /**
   * "shell" renders an always-visible tag in the application top bar.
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
      className={cn("beta-tag", variant === "auth" && "mb-4", className)}
      {...props}
    >
      <FlaskConical size={13} aria-hidden="true" className="shrink-0" />
      <span>{SYNTHETIC_BETA_LABEL}</span>
    </div>
  );
}
