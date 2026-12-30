import { useMemo, useState, type PointerEvent } from "react";
import { LANE_META, type RecordLane } from "@/config/lanes";
import type { LaneActivity } from "@/features/workspace/api";
import { buildSpectrum, density, type SpectrumData } from "./spectrum";

const CELL = 10;

function Marks({ data, laneHeight, gap }: { data: SpectrumData; laneHeight: number; gap: number }) {
  return (
    <>
      {data.lanes.map(({ lane, values }, row) => (
        <g key={lane} className={`lane-${lane}`}>
          {values.map((count, col) => count > 0 && (
            <rect key={col} x={col * CELL + 0.75} y={row * (laneHeight + gap)} width={CELL - 1.5} height={laneHeight} rx={laneHeight > 10 ? 1.2 : 0} opacity={density(count)} />
          ))}
        </g>
      ))}
    </>
  );
}

function describe(data: SpectrumData): string {
  const parts = data.lanes.map((l) => `${l.total} ${LANE_META[l.lane].label.toLowerCase()}`);
  return `Records from ${data.bins[0].label} to ${data.bins[data.bins.length - 1].label}: ${parts.join(", ")}`;
}

/** One patient's record at row height. Every lane keeps its place, so rows compare. */
export function SpectrumStrip({ activity, months = 36, end }: { activity: LaneActivity; months?: number; end?: number }) {
  const data = useMemo(() => buildSpectrum(activity, { months, end, allLanes: true }), [activity, months, end]);
  if (data.bins.length === 0) return <span className="row-meta">No dated records</span>;
  return (
    <svg className="spectrum spectrum-strip" viewBox={`0 0 ${data.bins.length * CELL} ${data.lanes.length * 4}`} preserveAspectRatio="none" role="img" aria-label={describe(data)}>
      <Marks data={data} laneHeight={3} gap={1} />
    </svg>
  );
}

interface RecordSpectrumProps {
  activity: LaneActivity;
  title: string;
  /** Opens the part of the record a lane stands for. */
  onLane?: (lane: RecordLane) => void;
  counts?: Partial<Record<RecordLane, number>>;
  defaultRange?: "recent" | "all";
}

const LANE_HEIGHT = 25;
const LANE_GAP = 3;

/** The record as a picture: a lane for each record type, a column for each period. */
export function RecordSpectrum({ activity, title, onLane, counts, defaultRange = "recent" }: RecordSpectrumProps) {
  const [range, setRange] = useState<"recent" | "all">(defaultRange);
  const [asTable, setAsTable] = useState(false);
  const [period, setHover] = useState<number | null>(null);
  const data = useMemo(() => buildSpectrum(activity, range === "recent" ? { months: 36 } : {}), [activity, range]);

  if (data.bins.length === 0) return null;

  // Incoming data or a range change may replace all the previous bins.
  const last = data.bins.length - 1;
  const hover = period === null ? null : Math.min(period, last);
  const inspected = hover ?? last;
  const values = data.lanes.filter((lane) => lane.values[inspected] > 0);
  const readout = values.map((lane) => `${lane.values[inspected]} ${LANE_META[lane.lane].label}`).join(", ");
  const height = data.lanes.length * (LANE_HEIGHT + LANE_GAP) - LANE_GAP;
  const years = data.bins.flatMap((bin, i) => (bin.end - bin.start < 12 && (i === 0 || Math.floor(bin.start / 12) !== Math.floor(data.bins[i - 1].start / 12)) && !(i === 0 && range === "recent" && bin.end > bin.start)
    ? [{ i, year: Math.floor(bin.start / 12) }] : []));
  const step = Math.ceil(years.length / 12);
  // A window that opens late in a year leaves no room for that year's label.
  const minGap = data.bins.length * 0.07;
  const labelled = years.filter((_, i) => i % step === 0).filter(({ i }, k, all) => k > 0 || !all[1] || all[1].i - i >= minGap);

  const track = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    const col = Math.floor(((event.clientX - box.left) / box.width) * data.bins.length);
    setHover(Math.min(Math.max(col, 0), data.bins.length - 1));
  };

  return (
    <section className="spectrum-block" aria-label={title}>
      <div className="section-head">
        <h2 className="section-title">{title}</h2>
        <div className="spectrum-tools">
          <div className="segmented" role="group" aria-label="Period">
            <button type="button" aria-pressed={range === "recent"} onClick={() => { setRange("recent"); setHover(null); }}>3 years</button>
            <button type="button" aria-pressed={range === "all"} onClick={() => { setRange("all"); setHover(null); }}>All time</button>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>
            {asTable ? "Show chart" : "Show as table"}
          </button>
        </div>
      </div>

      {asTable ? (
        <div className="table-wrap spectrum-table" tabIndex={0} role="region" aria-label={`${title} table`}>
          <table className="data-table">
            <thead>
              <tr><th scope="col">Period</th>{data.lanes.map((l) => <th key={l.lane} scope="col">{LANE_META[l.lane].label}</th>)}</tr>
            </thead>
            <tbody>
              {data.bins.map((bin, i) => data.lanes.some((l) => l.values[i] > 0) && (
                <tr key={bin.start}><td>{bin.label}</td>{data.lanes.map((l) => <td key={l.lane} className="num">{l.values[i] || ""}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="spectrum-grid">
          <ul className="spectrum-lanes" style={{ gap: LANE_GAP }}>
            {data.lanes.map(({ lane, total }) => {
              const label = <><span className={`lane-key lane-${lane}`}>{LANE_META[lane].label}</span><span className="num">{(counts?.[lane] ?? total).toLocaleString()}</span></>;
              return (
                <li key={lane} style={{ height: LANE_HEIGHT }}>
                  {onLane ? <button type="button" onClick={() => onLane(lane)}>{label}</button> : <span>{label}</span>}
                </li>
              );
            })}
          </ul>
          <div className="spectrum-plot" onPointerMove={track} onPointerDown={track}
            onPointerLeave={(e) => { if (e.pointerType !== "touch" && !e.currentTarget.matches(":focus-within")) setHover(null); }}>
            <svg className="spectrum" style={{ height }} viewBox={`0 0 ${data.bins.length * CELL} ${height}`} preserveAspectRatio="none" role="img" aria-label={describe(data)}>
              {data.lanes.map((l, row) => (
                <rect key={l.lane} className="spectrum-track" x={0} y={row * (LANE_HEIGHT + LANE_GAP)} width={data.bins.length * CELL} height={LANE_HEIGHT} />
              ))}
              <Marks data={data} laneHeight={LANE_HEIGHT} gap={LANE_GAP} />
              {hover !== null && <rect className="spectrum-cursor" x={hover * CELL} y={0} width={CELL} height={height} />}
            </svg>
            <input type="range" min={0} max={last} value={inspected}
              className="spectrum-inspector" style={{ height }} aria-label="Inspect record period"
              aria-valuetext={`${data.bins[inspected].label}, ${readout || "No records"}`}
              onFocus={() => setHover(inspected)} onBlur={() => setHover(null)}
              onChange={(e) => setHover(e.currentTarget.valueAsNumber)}
              onKeyDown={(e) => { if (e.key === "Escape") setHover(null); }} />
            <div className="spectrum-axis" aria-hidden="true">
              {labelled.map(({ i, year }, k, shown) => (
                <span key={year} className={shown.length > 5 && k % 3 ? "is-minor" : undefined} style={{ left: `${(i / data.bins.length) * 100}%` }}>{year}</span>
              ))}
            </div>
            {hover !== null && (
              <div aria-hidden="true" className={`spectrum-tip ${hover > data.bins.length / 2 ? "is-left" : ""}`} style={{ left: `${((hover + 0.5) / data.bins.length) * 100}%` }}>
                <strong>{data.bins[hover].label}</strong>
                {values.length > 0
                  ? values.map((l) => (
                    <span key={l.lane}><b className="num">{l.values[hover]}</b><span className={`lane-key lane-${l.lane}`}>{LANE_META[l.lane].label}</span></span>
                  ))
                  : <span>No records</span>}
              </div>
            )}
          </div>
          <p className="spectrum-legend">
            <span>Records per period</span>
            {["1", "2–4", "5–11", "12+"].map((label, i) => (
              <span key={label}><i aria-hidden="true" style={{ opacity: density([1, 2, 5, 12][i]) }} />{label}</span>
            ))}
            {data.bins[0].label.startsWith("Before ") && <span>First column · {data.bins[0].label}</span>}
          </p>
        </div>
      )}
    </section>
  );
}
