import { useMemo, useState, type PointerEvent } from "react";
import { useElementWidth } from "../hooks/useElementWidth";
import { atRisk, computeKM, survivalAt, timeAxis, type SurvivalData, type SurvivalPoint, type SurvivalStep } from "../utils/survival";

const HEIGHT = 330;
const PLOT = { left: 48, right: 12, top: 12, bottom: 48 };

interface Series {
  id: "recorded" | "comparison";
  label: string;
  points: SurvivalPoint[];
  curve: SurvivalStep[];
}

const percent = (s: number) => `${Math.round(s * 100)}%`;

function SurvivalTable({ series, axis }: { series: Series[]; axis: ReturnType<typeof timeAxis> }) {
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label="Survival by group">
      <table className="data-table">
        <thead>
          <tr><th scope="col">{axis.unit}</th>{series.map((s) => <th key={s.id} scope="col" className="right">{s.label}</th>)}</tr>
        </thead>
        <tbody>
          {axis.ticks.map((tick) => {
            const day = tick * axis.daysPerUnit;
            return (
              <tr key={tick}>
                <td>{tick}</td>
                {series.map((s) => <td key={s.id} className="right">{atRisk(s.points, day) > 0 ? `${percent(survivalAt(s.curve, day))} (${atRisk(s.points, day)} followed)` : "No one followed"}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Kaplan-Meier curves with the legend above the plot, so it never covers a curve. */
export function SurvivalChart({ data }: { data: SurvivalData }) {
  const [asTable, setAsTable] = useState(false);
  const [day, setDay] = useState<number | null>(null);
  const [frame, width] = useElementWidth(860);
  const series = useMemo<Series[]>(() => [
    { id: "recorded", label: `${data.gene}, recorded variant (n=${data.n_mutated})`, points: data.mutated, curve: computeKM(data.mutated) },
    { id: "comparison", label: `No matching record (n=${data.n_wildtype})`, points: data.wildtype, curve: computeKM(data.wildtype) },
  ], [data]);
  const all = [...data.mutated, ...data.wildtype];
  const axis = timeAxis(Math.max(...all.map((p) => p.t), 1));
  const deaths = all.filter((p) => p.e === 1).length;

  const x = (t: number) => PLOT.left + (t / axis.end) * (width - PLOT.left - PLOT.right);
  const y = (s: number) => PLOT.top + (1 - s) * (HEIGHT - PLOT.top - PLOT.bottom);
  const path = ({ curve, points }: Series) =>
    `M${x(0)},${y(1)}` + curve.slice(1).map((p) => `H${x(p.t)}V${y(p.s)}`).join("") + `H${x(Math.max(...points.map((p) => p.t)))}`;

  const track = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * width;
    const t = ((px - PLOT.left) / (width - PLOT.left - PLOT.right)) * axis.end;
    setDay(t >= 0 && t <= axis.end ? t : null);
  };

  return (
    <div>
      <div className="section-head">
        <h2 className="section-title">{data.gene}{data.hgvs ? ` ${data.hgvs}` : ""}: survival from first recorded visit</h2>
        <button type="button" className="btn btn-ghost btn-sm" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>{asTable ? "Show chart" : "Show as table"}</button>
      </div>
      {deaths === 0 && <p role="note" className="mb-3">No recorded deaths in this cohort. Everyone is censored at their last visit, so both curves stay at 100%.</p>}
      {asTable ? <SurvivalTable series={series} axis={axis} /> : (
        <>
          <ul className="chart-legend">
            {series.map((s) => <li key={s.id}><span className={`chart-key series-${s.id}`} aria-hidden="true" />{s.label}</li>)}
            <li className="row-meta">Ticks mark a last recorded visit</li>
          </ul>
          <div ref={frame} className="chart-frame neo-well" onPointerMove={track} onPointerLeave={() => setDay(null)}>
            <svg className="chart-svg" viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={`Kaplan-Meier plot for ${data.gene}: recorded variant and no matching record. ${deaths} recorded deaths among ${all.length} patients.`}>
              {[0, 0.25, 0.5, 0.75, 1].map((s) => (
                <g key={s}>
                  <line className={s === 0 ? "chart-axis" : "chart-grid"} x1={PLOT.left} x2={width - PLOT.right} y1={y(s)} y2={y(s)} />
                  <text x={PLOT.left - 8} y={y(s) + 4} textAnchor="end">{percent(s)}</text>
                </g>
              ))}
              {axis.ticks.map((tick) => <text key={tick} x={x(tick * axis.daysPerUnit)} y={HEIGHT - PLOT.bottom + 20} textAnchor="middle">{tick}</text>)}
              <text x={(PLOT.left + width - PLOT.right) / 2} y={HEIGHT - 6} textAnchor="middle">{axis.unit} from first recorded visit</text>
              {series.filter((s) => s.points.length > 0).map((s) => (
                <g key={s.id} className={`series-${s.id}`}>
                  {/* The comparison is dashed and drawn last, so both show where they coincide. */}
                  <path className="chart-line" d={path(s)} strokeDasharray={s.id === "comparison" ? "7 6" : undefined} />
                  {s.points.filter((p) => p.e === 0).map((p, i) => {
                    const at = y(survivalAt(s.curve, p.t));
                    return <line key={i} className="chart-tick" x1={x(p.t)} x2={x(p.t)} y1={s.id === "recorded" ? at - 7 : at} y2={s.id === "recorded" ? at : at + 7} />;
                  })}
                </g>
              ))}
              {day !== null && <line className="chart-cursor" x1={x(day)} x2={x(day)} y1={PLOT.top} y2={HEIGHT - PLOT.bottom} />}
            </svg>
            {day !== null && (
              <div className={`spectrum-tip ${day > axis.end / 2 ? "is-left" : ""}`} style={{ left: `${(x(day) / width) * 100}%` }}>
                <strong>{(day / axis.daysPerUnit).toFixed(1)} {axis.unit.toLowerCase()}</strong>
                {series.map((s) => (
                  <span key={s.id}><span className={`chart-key series-${s.id}`} /><b className="num">{atRisk(s.points, day) ? percent(survivalAt(s.curve, day)) : "None"}</b>{atRisk(s.points, day)} followed</span>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
