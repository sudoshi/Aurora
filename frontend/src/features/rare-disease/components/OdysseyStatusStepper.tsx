import { ODYSSEY_LABELS, ODYSSEY_STATES, type OdysseyStatus } from "../types";

interface OdysseyStatusStepperProps {
  current: OdysseyStatus;
  allowed: OdysseyStatus[];
  /** Stages the odyssey has already been in. */
  visited?: OdysseyStatus[];
  onTransition: (to: OdysseyStatus) => void;
  isPending: boolean;
}

export function OdysseyStatusStepper({ current, allowed, visited = [], onTransition, isPending }: OdysseyStatusStepperProps) {
  return (
    <div className="stack">
      <ol className="stages odyssey-stages" aria-label="Stages of the odyssey" tabIndex={0}>
        {ODYSSEY_STATES.map((state) => (
          <li key={state} aria-current={state === current ? "step" : undefined} className={visited.includes(state) ? "is-visited" : undefined}>
            {ODYSSEY_LABELS[state]}
          </li>
        ))}
      </ol>
      {allowed.length > 0 && (
        <div className="page-actions">
          <span>Move to</span>
          {allowed.map((to) => (
            <button key={to} type="button" className="btn btn-secondary btn-sm" disabled={isPending} onClick={() => onTransition(to)}>{ODYSSEY_LABELS[to]}</button>
          ))}
        </div>
      )}
    </div>
  );
}
