import { AlertTriangle, CheckCircle2, CircleAlert } from "lucide-react";

export interface ActionResult {
  tone: "done" | "warning" | "critical";
  text: string;
}

const LOOK = {
  done: { className: "", Icon: CheckCircle2 },
  warning: { className: "notice-warning", Icon: AlertTriangle },
  critical: { className: "notice-critical", Icon: CircleAlert },
};

/** What the last action did, announced to assistive technology. */
export function ActionNotice({ result }: { result: ActionResult | null }) {
  if (!result) return null;
  const { className, Icon } = LOOK[result.tone];
  return (
    <div className={`notice ${className}`} role={result.tone === "critical" ? "alert" : "status"}>
      <Icon size={16} aria-hidden="true" />
      <p>{result.text}</p>
    </div>
  );
}
