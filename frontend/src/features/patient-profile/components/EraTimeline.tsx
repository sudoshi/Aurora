import type { ConditionEra, DrugEra } from "../types/profile";
import { dateMs, eventDates } from "../utils/events";

interface Era { key: string; lane: "condition" | "medication"; name: string; start: string; end: string | null; note: string }

/** Unbroken periods of a problem or a drug, merged from the separate entries. */
export function EraTimeline({ conditionEras, drugEras }: { conditionEras: ConditionEra[]; drugEras: DrugEra[] }) {
  const eras: Era[] = [
    ...conditionEras.map((e): Era => ({ key: `c${e.id}`, lane: "condition", name: e.condition_name, start: e.start_date, end: e.end_date, note: e.occurrence_count > 1 ? `, ${e.occurrence_count} entries` : "" })),
    ...drugEras.map((e): Era => ({ key: `d${e.id}`, lane: "medication", name: e.drug_name, start: e.start_date, end: e.end_date, note: e.gap_days > 0 ? `, ${e.gap_days} days without a supply` : "" })),
  ].sort((a, b) => a.lane.localeCompare(b.lane) || dateMs(a.start) - dateMs(b.start));
  if (eras.length === 0) return null;
  const now = Date.now();
  const min = Math.min(...eras.map((e) => dateMs(e.start)));
  const span = Math.max(now, ...eras.map((e) => (e.end ? dateMs(e.end) : now))) - min || 1;
  const at = (ms: number) => ((ms - min) / span) * 100;

  return (
    <>
      <div className="section-head"><h2 className="section-title">Continuous periods</h2><span className="lane-legend"><span className="lane-key lane-condition">Problem</span><span className="lane-key lane-medication">Medication</span></span></div>
      <ul className="eras">
        {eras.map((e) => {
          const left = at(dateMs(e.start));
          const dates = `${eventDates({ start_date: e.start, end_date: e.end })}${e.end ? "" : " to now"}${e.note}`;
          return (
            <li key={e.key} title={dates}><span className="era-name">{e.name}</span>
              <span className="era-track"><span className={`era-bar lane-${e.lane} ${e.end ? "" : "is-open"}`} style={{ left: `${left}%`, width: `${Math.max(at(e.end ? dateMs(e.end) : now) - left, 0.8)}%` }} /></span>
              <span className="row-meta">{dates}</span></li>
          );
        })}
      </ul>
    </>
  );
}
