import type { ReactNode } from "react";
import { humanize } from "@/lib/dates";
import type { AdvisoryEnvelope } from "../types/decision-support";

interface AdvisoryOutcomeProps {
  isPending: boolean;
  isError: boolean;
  /** Undefined until the tool has run. */
  data: AdvisoryEnvelope | undefined;
  /** What the tool does, shown before the first run. */
  intro: string;
  failure: string;
  degradedTitle: string;
  degradedText: string;
  children: ReactNode;
}

/** The states every Copilot tool shares: not run, running, failed, no model, result. */
export function AdvisoryOutcome({ isPending, isError, data, intro, failure, degradedTitle, degradedText, children }: AdvisoryOutcomeProps) {
  if (isPending) return <div role="status" aria-label="Working"><div className="skeleton skeleton-card" /></div>;
  if (isError) return <p role="alert" className="notice notice-critical">{failure} Try again.</p>;
  if (!data) return <p className="section-note">{intro}</p>;
  return (
    <div className="stack" style={{ gap: 12 }}>
      {data.ai_status === "degraded" && (
        <div role="status" className="notice notice-warning">
          <div><strong>{degradedTitle}</strong><p>{degradedText}</p></div>
        </div>
      )}
      {children}
      {(data.disclaimer || data.evidence_grade) && (
        <p className="section-note">{data.evidence_grade && `Evidence grade: ${humanize(data.evidence_grade)}. `}{data.disclaimer}</p>
      )}
    </div>
  );
}

export function EvidenceList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="prose">
      <h4>{title}</h4>
      <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </div>
  );
}
