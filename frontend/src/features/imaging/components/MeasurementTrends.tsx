import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge } from "@/components/ui/Badge";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { formatDate } from "@/lib/dates";
import { useMeasurementTrends, usePatientMeasurements } from "../hooks/useImaging";
import { bodyPartName, formatValue, measurementTypeName, monthName, plural, signedPercent } from "../lib/labels";
import { changeSinceFirst, seriesFromMeasurements, seriesFromTrend, type TrendPoint, type TrendSeries } from "../lib/trends";

const FIRST_SHOWN = 9;

function PointTip({ active, payload, unit, first }: { active?: boolean; payload?: readonly { payload?: TrendPoint }[]; unit: string; first: number }) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="trend-tip">
      <strong>{formatValue(point.value)} {unit}</strong>
      {formatDate(point.date)}{first > 0 && point.value !== first ? `, ${signedPercent(((point.value - first) / first) * 100)} since the first` : ""}
    </div>
  );
}

function Trend({ series, domain, max }: { series: TrendSeries; domain: [number, number]; max: number }) {
  const last = series.points[series.points.length - 1];
  const change = changeSinceFirst(series.points);
  return (
    <figure className="trend">
      <figcaption>
        <strong>{series.name}{series.computed && <> <Badge variant="accent">AI</Badge></>}</strong>
        <span className="num">{formatValue(last.value)} {series.unit}{change !== null && `, ${signedPercent(change)}`}</span>
      </figcaption>
      <div className="trend-chart-well">
        <ResponsiveContainer width="100%" height={118}>
          <LineChart data={series.points} margin={{ top: 6, right: 26, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
            <XAxis dataKey="time" type="number" domain={domain} ticks={domain} tickFormatter={monthName} tick={{ fill: "var(--text-muted)", fontSize: 12 }} axisLine={{ stroke: "var(--border-hover)" }} tickLine={false} interval={0} padding={{ left: 14, right: 14 }} />
            <YAxis domain={[0, max]} ticks={[0, max]} tickFormatter={formatValue} width={34} tick={{ fill: "var(--text-muted)", fontSize: 12 }} axisLine={false} tickLine={false} />
            <Tooltip content={<PointTip unit={series.unit} first={series.points[0].value} />} cursor={{ stroke: "var(--border-hover)" }} />
            <Line dataKey="value" type="linear" stroke="var(--domain-measurement)" strokeWidth={2} dot={{ r: 4, fill: "var(--domain-measurement)", stroke: "var(--bg-well)", strokeWidth: 1.5 }} activeDot={{ r: 5 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

function TrendTable({ series }: { series: TrendSeries[] }) {
  return (
    <div className="table-wrap panel panel-flush" tabIndex={0} role="region" aria-label="Measurements by date">
      <table className="data-table">
        <thead><tr><th scope="col">Measurement</th><th scope="col">Date</th><th scope="col" className="right">Value</th><th scope="col">Source</th></tr></thead>
        <tbody>
          {series.flatMap((s) => s.points.map((p) => (
            <tr key={`${s.key}${p.date}`}><td className="strong">{s.name}</td><td className="num">{formatDate(p.date)}</td><td className="num right">{formatValue(p.value)} {s.unit}</td><td>{s.computed ? "Includes AI values" : "Recorded"}</td></tr>
          )))}
        </tbody>
      </table>
    </div>
  );
}

/** The top of a shared axis: the next round number above the largest value. */
function niceMax(value: number): number {
  if (value <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(value));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((m) => m * step).find((m) => m >= value) ?? value;
}

/** Every lesion or value measured more than once, each on its own small chart with shared axes. */
export function MeasurementTrends({ personId }: { personId: number }) {
  const [type, setType] = useState("");
  const [site, setSite] = useState("");
  const [asTable, setAsTable] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const all = usePatientMeasurements(personId);
  const trend = useMeasurementTrends(personId, type, site || undefined);

  const measurements = useMemo(() => all.data ?? [], [all.data]);
  const types = [...new Set(measurements.map((m) => m.measurement_type))].sort();
  const sites = [...new Set(measurements.filter((m) => m.measurement_type === type).map((m) => m.body_site).filter((s): s is string => Boolean(s)))].sort();
  const series = useMemo(() => (type ? seriesFromTrend(trend.data ?? [], measurements) : seriesFromMeasurements(measurements)), [type, trend.data, measurements]);

  const active = type ? trend : all;
  const repeated = series.filter((s) => s.points.length > 1);
  const once = series.filter((s) => s.points.length === 1);
  const times = repeated.flatMap((s) => s.points.map((p) => p.time));
  const domain: [number, number] = [Math.min(...times), Math.max(...times)];
  const max = (unit: string) => niceMax(Math.max(...repeated.filter((s) => s.unit === unit).flatMap((s) => s.points.map((p) => p.value))));
  const shown = showAll ? repeated : repeated.slice(0, FIRST_SHOWN);

  return (
    <section aria-labelledby="trends-title">
      <div className="section-head">
        <h2 className="section-title" id="trends-title">Measurements over time</h2>
        <span className="section-note">{repeated.length > 0 ? "Charts with the same unit share one scale." : ""}</span>
        {series.length > 0 && <button type="button" className="btn btn-ghost btn-sm" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>{asTable ? "Show charts" : "Show as table"}</button>}
      </div>
      {types.length > 1 || sites.length > 1 ? (
        <div className="toolbar" style={{ marginBottom: 12 }}>
          <select className="form-input form-select" aria-label="Measurement type" value={type} onChange={(e) => { setType(e.target.value); setSite(""); }}>
            <option value="">All measurement types</option>
            {types.map((t) => <option key={t} value={t}>{measurementTypeName(t)}</option>)}
          </select>
          {type && sites.length > 1 && (
            <select className="form-input form-select" aria-label="Body site" value={site} onChange={(e) => setSite(e.target.value)}>
              <option value="">All body sites</option>
              {sites.map((s) => <option key={s} value={s}>{bodyPartName(s)}</option>)}
            </select>
          )}
        </div>
      ) : null}
      {(active.isLoading || all.isLoading) && <div role="status" className="skeleton skeleton-card" aria-label="Loading measurements" />}
      {active.isError && <QueryErrorState message="Unable to load the measurements." onRetry={() => active.refetch()} isRetrying={active.isFetching} />}
      {active.isSuccess && series.length === 0 && <p className="section-note">No measurement is recorded. Open a study to add one.</p>}
      {asTable ? series.length > 0 && <TrendTable series={series} /> : (
        <div className="stack" style={{ gap: 12 }}>
          {shown.length > 0 && <div className="trend-grid">{shown.map((s) => <Trend key={s.key} series={s} domain={domain} max={max(s.unit)} />)}</div>}
          {repeated.length > shown.length && <button type="button" className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setShowAll(true)}>Show {repeated.length - shown.length} more</button>}
          {once.length > 0 && (
            <div className="trend-once">
              <p className="section-note">{plural(once.length, "value")} measured once</p>
              <div className="toolbar" style={{ marginTop: 6 }}>{once.map((s) => <span key={s.key} className="badge">{s.name}: {formatValue(s.points[0].value)} {s.unit}, {formatDate(s.points[0].date)}</span>)}</div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
