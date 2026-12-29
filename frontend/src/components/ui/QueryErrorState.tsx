import { useState } from "react";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";

interface QueryErrorStateProps {
  message: string;
  onRetry?: () => unknown;
  isRetrying?: boolean;
  maxRetries?: number;
  compact?: boolean;
}

/**
 * Accessible, safe error state with bounded manual retry.
 * Never exposes raw server error stacks or internal details.
 */
export function QueryErrorState({
  message,
  onRetry,
  isRetrying = false,
  maxRetries = 3,
  compact = false,
}: QueryErrorStateProps) {
  const [attempts, setAttempts] = useState(0);
  const exhausted = attempts >= maxRetries;

  const handleRetry = () => {
    if (!onRetry || isRetrying || exhausted) return;
    setAttempts((prev) => prev + 1);
    void onRetry();
  };

  return (
    <div
      role="alert"
      className={
        compact
          ? "flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#F0607A]/30 bg-[#F0607A]/10 px-3 py-2 text-xs text-[#F0607A]"
          : "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#F0607A]/30 bg-[#F0607A]/10 p-4 text-sm text-[#F0607A]"
      }
    >
      <div className="flex items-start gap-2 min-w-0">
        <AlertCircle size={compact ? 13 : 16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p>{message}</p>
          {exhausted && onRetry && (
            <p className="mt-1 text-xs text-[#F4A6B4]">
              Retry limit reached ({maxRetries} attempts). Refresh the page or try again later.
            </p>
          )}
        </div>
      </div>

      {onRetry && !exhausted && (
        <button
          type="button"
          onClick={handleRetry}
          disabled={isRetrying}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#F0607A]/40 bg-[#10102A] px-2.5 py-1 text-xs font-medium text-[#E8ECF4] hover:border-[#F0607A] disabled:opacity-50 transition-colors shrink-0"
        >
          {isRetrying ? (
            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw size={12} aria-hidden="true" />
          )}
          {isRetrying ? "Retrying..." : "Retry"}
        </button>
      )}
    </div>
  );
}
