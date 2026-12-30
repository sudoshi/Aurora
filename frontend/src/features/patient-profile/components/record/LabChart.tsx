import { useState, type PointerEvent } from "react";
import { formatDate } from "@/lib/dates";
import { dateMs, formatNumber } from "../../utils/events";
import { isOutside, labScale, type LabSeries, type Scale } from "../../utils/labs";

function Band({ series, scale }: { series: LabSeries; scale: Scale }) {
  if (series.low == null && series.high == null) return null;
  const top = series.high != null ? scale.y(series.high) : 0;
  const bottom = series.low != null ? scale.y(series.low) : 100;
  return <rect className="lab-band" x={0} width={100} y={top} height={Math.max(bottom - top, 0)} />;
}

function Line({ series, scale }: { series: LabSeries; scale: Scale }) {
  const points = series.values.map((v) => `${scale.x(dateMs(v.date))},${scale.y(v.value)}`).join(" ");
  return <polyline className="lab-line" points={points} vectorEffect="non-scaling-stroke" />;
}

function Points({ series, scale }: { series: LabSeries; scale: Scale }) {
  return <>{series.values.map((v) => (
    <span key={v.id} className={isOutside(v.position) ? "lab-point is-outside" : "lab-point"} style={{ left: `${scale.x(dateMs(v.date))}%`, top: `${scale.y(v.value)}%` }} />
  ))}</>;
}

/** Row-height trend. The numbers beside it carry the detail. */
export function LabSpark({ series }: { series: LabSeries }) {
  const scale = labScale(series);
  const last = series.latest;
  return (
    <span className="lab-spark" aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none"><Band series={series} scale={scale} /><Line series={series} scale={scale} /></svg>
      <span className={isOutside(last.position) ? "lab-point is-outside" : "lab-point"} style={{ left: `${scale.x(dateMs(last.date))}%`, top: `${scale.y(last.value)}%` }} />
    </span>
  );
}

export function LabChart({ series }: { series: LabSeries }) {
  const [hover, setHover] = useState<number | null>(null);
  const scale = labScale(series);
  const { values, unit, low, high } = series;

  const track = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * 100;
    const distance = values.map((v) => Math.abs(scale.x(dateMs(v.date)) - at));
    setHover(distance.indexOf(Math.min(...distance)));
  };
  const active = hover === null ? null : values[hover];
  const left = active ? scale.x(dateMs(active.date)) : 0;

  return (
    <div className="lab-chart">
      <div className="lab-axis-y" aria-hidden="true">
        {[scale.max, scale.min].filter((v, i, all) => all.indexOf(v) === i).map((v) => <span key={v} style={{ top: `${scale.y(v)}%` }}>{formatNumber(v)}</span>)}
      </div>
      <div className="lab-plot" onPointerMove={track} onPointerLeave={() => setHover(null)}
        role="img" aria-label={`${series.name}: ${values.length} results from ${formatDate(values[0].date)} to ${formatDate(series.latest.date)}, latest ${formatNumber(series.latest.value)} ${unit}`}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none"><Band series={series} scale={scale} /><Line series={series} scale={scale} /></svg>
        <Points series={series} scale={scale} />
        {active && <span className="lab-cursor" style={{ left: `${left}%` }} />}
        {active && (
          <span className={`spectrum-tip ${left > 55 ? "is-left" : ""}`} style={{ left: `${left}%` }}>
            <strong>{formatNumber(active.value)} {unit}</strong>
            <span className="tip-line">{formatDate(active.date)}{isOutside(active.position) ? `, ${active.position}` : ""}</span>
          </span>
        )}
      </div>
      <div className="lab-axis-x" aria-hidden="true"><span>{formatDate(values[0].date)}</span>{values.length > 1 && <span>{formatDate(series.latest.date)}</span>}</div>
      {(low != null || high != null) && <p className="lab-note"><span className="lab-band-key" />Reference range</p>}
    </div>
  );
}
