import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

interface ProviderCardProps {
  name: string;
  meta: ReactNode;
  enabled: boolean;
  readOnly: boolean;
  startOpen?: boolean;
  onToggle: (enabled: boolean) => void;
  children: ReactNode;
}

/** One provider: its switch, and its settings behind a disclosure. */
export function ProviderCard({ name, meta, enabled, readOnly, startOpen = false, onToggle, children }: ProviderCardProps) {
  const [open, setOpen] = useState(startOpen);
  return (
    <li className="panel">
      <div className="provider-head">
        <div className="row-main"><h2 className="section-title">{name}</h2><p className="section-note">{meta}</p></div>
        <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open} aria-label={`${readOnly ? "View details" : "Configure"} for ${name}`} onClick={() => setOpen(!open)}>
          {readOnly ? "View details" : "Configure"}<ChevronDown size={15} aria-hidden="true" style={open ? { transform: "rotate(180deg)" } : undefined} />
        </button>
        <button type="button" role="switch" aria-label={`Enable ${name}`} aria-checked={enabled} disabled={readOnly} className={enabled ? "toggle active" : "toggle"} onClick={() => onToggle(!enabled)} />
      </div>
      {open && <div className="provider-body">{children}</div>}
    </li>
  );
}

export function TestOutcome({ result }: { result: { success: boolean; message: string; details?: Record<string, unknown> } }) {
  const details = Object.entries(result.details ?? {}).filter(([, value]) => value !== null);
  return (
    <div role="status" className={result.success ? "notice notice-info" : "notice notice-critical"} style={{ marginTop: 12 }}>
      <div>
        <p>{result.message}</p>
        {details.length > 0 && <dl className="definition">{details.map(([key, value]) => <div key={key} style={{ display: "contents" }}><dt>{key.replace(/_/g, " ")}</dt><dd>{Array.isArray(value) ? value.join(", ") : String(value)}</dd></div>)}</dl>}
      </div>
    </div>
  );
}
