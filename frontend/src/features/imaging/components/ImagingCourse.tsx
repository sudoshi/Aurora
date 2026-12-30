import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { formatDate } from "@/lib/dates";
import type { DrugExposure, TimelineStudy } from "../types";
import { buildCourse } from "../lib/course";
import { bodyPartName, modalityName, plural, studyTitle } from "../lib/labels";

interface Tip { lane: string; at: number; title: string; detail: string }

function period(drug: DrugExposure): string {
  return `${formatDate(drug.start_date)} to ${drug.end_date ? formatDate(drug.end_date) : "now"}`;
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
  const course = useMemo(() => buildCourse(studies, drugs), [studies, drugs]);
  if (!course) return null;

  const hover = (next: Tip) => ({ onMouseEnter: () => setTip(next), onFocus: () => setTip(next), onMouseLeave: () => setTip(null), onBlur: () => setTip(null) });
  const tipFor = (lane: string) => tip?.lane === lane && (
    <span className={tip.at > 60 ? "course-tip is-left" : "course-tip"} style={{ left: `${tip.at}%` }} role="presentation"><strong>{tip.title}</strong>{tip.detail}</span>
  );

  return (
    <section className="panel" aria-labelledby="course-title">
      <div className="section-head">
        <h2 className="section-title" id="course-title">Studies and treatment</h2>
        <button type="button" className="btn btn-ghost btn-sm" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>{asTable ? "Show chart" : "Show as table"}</button>
      </div>
      {asTable ? <CourseTable studies={studies} drugs={drugs} /> : (
        <div className="course">
          <span className="course-group">Studies</span>
          {course.modalities.map(({ name, marks }) => [
            <span key={`${name}-n`} className="course-name">{name}</span>,
            <div key={name} className="course-lane">
              {marks.map(({ study, at }) => {
                const detail = [formatDate(study.study_date), bodyPartName(study.body_part), study.measurement_count ? plural(study.measurement_count, "measurement") : null].filter(Boolean).join(", ");
                return <Link key={study.id} className="course-mark" style={{ left: `${at}%` }} to={`/imaging/studies/${study.id}`} state={{ fromPatient: personId }} aria-label={`${studyTitle(study)}, ${detail}`} {...hover({ lane: `m${name}`, at, title: studyTitle(study), detail })} />;
              })}
              {tipFor(`m${name}`)}
            </div>,
          ])}
          {course.treatments.length > 0 && <span className="course-group">Treatment{course.hiddenTreatments > 0 ? `, latest ${course.treatments.length}. The table lists ${course.hiddenTreatments} more.` : ""}</span>}
          {course.treatments.map(({ name, bars }) => [
            <span key={`${name}-n`} className="course-name">{name}</span>,
            <div key={name} className="course-lane">
              {bars.map((bar, i) => (
                <span key={i} className={`course-bar${bar.earlier ? " is-earlier" : ""}${bar.ongoing ? " is-ongoing" : ""}`} style={{ left: `${bar.left}%`, width: `${bar.width}%` }} role="img" aria-label={`${name}, ${period(bar.drug)}`}
                  {...hover({ lane: `t${name}`, at: bar.left + Math.min(bar.width, 100 - bar.left) / 2, title: name, detail: period(bar.drug) })} />
              ))}
              {tipFor(`t${name}`)}
            </div>,
          ])}
          <div className="course-axis" aria-hidden="true">{course.ticks.map((t) => <span key={t.label} style={{ left: `${t.at}%` }}>{t.label}</span>)}</div>
        </div>
      )}
    </section>
  );
}
