import { useElementWidth } from "@/hooks/useElementWidth";
import { layoutTimelineMarks, spacedTimelineTicks } from "@/components/charts/timelineLayout";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { formatDate } from "@/lib/dates";
import type { DrugExposure, TimelineStudy } from "../types";
import { buildCourse } from "../lib/course";
import { bodyPartName, modalityName, plural, studyTitle } from "../lib/labels";

interface Tip { lane: string; level: number; at: number; title: string; detail: string }

function period(drug: DrugExposure): string {
  return drug.end_date
    ? `${formatDate(drug.start_date)} to ${formatDate(drug.end_date)}`
    : `${formatDate(drug.start_date)}, end date unknown`;
}

function CourseTable({ studies, drugs }: { studies: TimelineStudy[]; drugs: DrugExposure[] }) {
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label="Imaging course">
      <table className="data-table">
        <thead><tr><th scope="col">Type</th><th scope="col">Study or treatment</th><th scope="col">Date</th></tr></thead>
        <tbody>
          {studies.map((s) => <tr key={`s${s.id}`}><td>{modalityName(s.modality)}</td><td className="strong">{studyTitle(s)}</td><td className="num">{formatDate(s.study_date)}</td></tr>)}
          {drugs.map((d, i) => <tr key={`d${i}`}><td>Treatment</td><td className="strong">{d.drug_name}</td><td className="num">{period(d)}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}

/** Studies and treatments on one time axis, to read a scan against what was being given. */
export function ImagingCourse({ studies, drugs, personId }: { studies: TimelineStudy[]; drugs: DrugExposure[]; personId: number }) {
  const [asTable, setAsTable] = useState(false);
  const [tip, setTip] = useState<Tip | null>(null);
  const { ref: axis, width } = useElementWidth(640);
  const course = useMemo(() => buildCourse(studies, drugs), [studies, drugs]);
  if (!course) return null;

  const hover = (next: Tip) => ({
    onMouseEnter: () => setTip(next),
    onFocus: () => setTip(next),
    onMouseLeave: () => setTip(null),
    onBlur: () => setTip(null),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === "Escape" && tip) { event.preventDefault(); setTip(null); }
    },
  });
  const tipFor = (lane: string) => tip?.lane === lane && (
    <span className="course-tip" style={{
      left: Math.max(0, Math.min(width - 300, width * tip.at / 100 - 150)),
      bottom: `calc(100% + ${6 - tip.level * 28}px)`,
    }} aria-hidden="true">
      <strong>{tip.title}</strong>{tip.detail}
    </span>
  );

  return (
    <section className="panel" aria-labelledby="course-title">
      <div className="section-head">
        <h2 className="section-title" id="course-title">Studies and treatment</h2>
        <button type="button" className="btn btn-ghost btn-sm" aria-pressed={asTable} onClick={() => { setTip(null); setAsTable((v) => !v); }}>{asTable ? "Show chart" : "Show as table"}</button>
      </div>
      {asTable ? <CourseTable studies={studies} drugs={drugs} /> : (
        <div className="course-well">
          <div className="course-legend">
            <span className="course-legend-item"><span className="course-legend-dot" />Imaging study</span>
            {course.treatments.some(t => t.bars.some(bar => bar.drug.end_date)) && <span className="course-legend-item"><span className="course-legend-bar" />Treatment window</span>}
            {course.treatments.some(t => t.bars.some(bar => !bar.drug.end_date)) && <span className="course-legend-item"><span className="course-start" />Treatment start, end date unknown</span>}
          </div>
          <div className="course">
            <span className="course-group">Studies</span>
            {course.modalities.map(({ name, marks }) => {
              const { placed, levels } = layoutTimelineMarks(
                marks.map((m) => ({ ...m, start: m.at, end: null })), 0, 100, width,
              );
              return [
                <span key={`m-${name}-n`} className="course-name">{name}</span>,
                <div key={`m-${name}`} className="course-lane" style={{ minHeight: levels * 28 }}>
                  {placed.map(({ mark: { study, at }, level, left, inset }) => {
                    const detail = [formatDate(study.study_date), bodyPartName(study.body_part),
                      study.measurement_count ? plural(study.measurement_count, "measurement") : null].filter(Boolean).join(", ");
                    return (
                      <Link key={study.id} className="course-mark" style={{ left, top: level * 28 + 1 }}
                        to={`/imaging/studies/${study.id}`} state={{ fromPatient: personId }} aria-label={`${studyTitle(study)}, ${detail}`}
                        {...hover({ lane: `m${name}`, level, at, title: studyTitle(study), detail })}>
                        <span className="course-dot" style={{ left: inset }} />
                      </Link>
                    );
                  })}
                  {tipFor(`m${name}`)}
                </div>,
              ];
            })}
            {drugs.length > 0 && <span className="course-group">Treatment{course.hiddenTreatments > 0 ? ` · ${plural(course.hiddenTreatments, "additional entry", "additional entries")} in the table` : ""}</span>}
            {course.treatments.map(({ name, bars }) => {
              const { placed, levels } = layoutTimelineMarks(
                bars.map((bar, index) => ({ bar, index, start: bar.left, end: bar.left + bar.width })), 0, 100, width,
              );
              return [
                <span key={`t-${name}-n`} className="course-name">{name}</span>,
                <div key={`t-${name}`} className="course-lane" style={{ minHeight: levels * 28 }}>
                  {placed.map(({ mark: { bar, index }, left, target, inset, length, level }) => (
                    <span key={index} tabIndex={0} className="course-bar" style={{ left, width: target, top: level * 28 + 1 }}
                      role="img" aria-label={`${name}, ${period(bar.drug)}`}
                      {...hover({ lane: `t${name}`, level, at: bar.left + bar.width / 2, title: name, detail: period(bar.drug) })}>
                      {bar.drug.end_date ? (
                        <span className={`course-duration${bar.earlier ? " is-earlier" : ""}`} style={{ left: inset, width: length }} />
                      ) : <span className="course-start" style={{ left: inset }} />}
                    </span>
                  ))}
                  {tipFor(`t${name}`)}
                </div>,
              ];
            })}
            <div ref={axis} className="course-axis" aria-hidden="true">
              {spacedTimelineTicks(course.ticks, 0, 100, width).map((t) => <span key={t.at} style={{ left: `${t.at}%` }}>{t.label}</span>)}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
