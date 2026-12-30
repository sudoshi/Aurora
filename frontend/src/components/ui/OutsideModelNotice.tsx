import { isAiConnected, isSyntheticBeta } from "@/lib/syntheticBeta";
import { cn } from "@/lib/utils";

/** Tells people in the synthetic beta where their words go before they type them. */
export function OutsideModelNotice({ className }: { className?: string }) {
  if (!isSyntheticBeta() || !isAiConnected()) return null;
  return (
    <p role="note" aria-label="Where your questions go" className={cn("section-note", className)}>
      Abby uses Google Gemini. Your questions and the synthetic records they need are sent to Google, which may use them to improve its products. Never enter real patient or personal information.
    </p>
  );
}
