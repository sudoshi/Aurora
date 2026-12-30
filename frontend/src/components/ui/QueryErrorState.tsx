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
    <div role="alert" className={`notice notice-critical${compact ? " notice-compact" : ""}`}>
      <AlertCircle size={compact ? 14 : 16} className="shrink-0" aria-hidden="true" />
      <div className="row-main">
        <p>{message}</p>
        {exhausted && onRetry && (
          <p className="row-meta">Retry limit reached ({maxRetries} attempts). Refresh the page or try again later.</p>
        )}
      </div>
      {onRetry && !exhausted && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={handleRetry} disabled={isRetrying}>
          {isRetrying ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={13} aria-hidden="true" />}
          {isRetrying ? "Retrying..." : "Retry"}
        </button>
      )}
    </div>
  );
}
