import { plural } from "@/features/imaging/lib/labels";
import { RATINGS, tagLabel } from "../lib/similarity";
import type { SimilarPatientResult } from "../types";

interface TagCount { tag: string; total: number; good: number }

const isGood = (r: SimilarPatientResult) => r.outcome?.clinician_rating === "excellent" || r.outcome?.clinician_rating === "good";

function countTags(rated: SimilarPatientResult[]): TagCount[] {
  const counts = new Map<string, TagCount>();
  rated.forEach((r) => r.outcome?.decision_tags.forEach((tag) => {
    const current = counts.get(tag) ?? { tag, total: 0, good: 0 };
    counts.set(tag, { tag, total: current.total + 1, good: current.good + (isGood(r) ? 1 : 0) });
  }));
  return [...counts.values()].sort((a, b) => b.total - a.total || a.tag.localeCompare(b.tag)).slice(0, 8);
}

/** What clinicians recorded about the matched patients. Counts only: the groups are too small for rates. */
export function OutcomeSidebar({ results }: { results: SimilarPatientResult[] }) {
  const rated = results.filter((r) => r.outcome?.clinician_rating);
  const tiers = RATINGS.map((r) => ({ ...r, count: rated.filter((x) => x.outcome?.clinician_rating === r.value).length })).filter((t) => t.count > 0);
  const tags = countTags(rated);
  return (
    <section className="panel" aria-labelledby="outcomes-title">
      <div className="section-head"><h2 className="section-title" id="outcomes-title">Outcomes in this group</h2></div>
      {rated.length === 0 ? <p className="section-note">No clinician-assessed outcomes are recorded among these similar records yet.</p> : (
        <>
          <p className="section-note" style={{ marginBottom: 10 }}>{rated.length} of {plural(results.length, "record")} assessed by a clinician.</p>
          <div className="outcome-bar outcome-track" aria-hidden="true">{tiers.map((t) => <span key={t.value} className={`outcome-${t.value}`} style={{ flexGrow: t.count }} title={`${t.label}: ${t.count}`} />)}</div>
          <table className="ranked" style={{ marginTop: 10 }}>
            <thead><tr><th scope="col">Outcome</th><th scope="col" className="num">Records</th></tr></thead>
            <tbody>{tiers.map((t) => <tr key={t.value}><th scope="row"><span className={`outcome-key outcome-${t.value}`}>{t.label}</span></th><td className="num">{t.count}</td></tr>)}</tbody>
          </table>
          {tags.length > 0 && (
            <table className="ranked" style={{ marginTop: 16 }}>
              <thead><tr><th scope="col">Decision recorded</th><th scope="col" className="num">Records</th><th scope="col" className="num">Good or better</th></tr></thead>
              <tbody>{tags.map((t) => <tr key={t.tag}><th scope="row">{tagLabel(t.tag)}</th><td className="num">{t.total}</td><td className="num">{t.good}</td></tr>)}</tbody>
            </table>
          )}
          <p className="section-note" style={{ marginTop: 12 }}>A description of these records only. It does not show that a decision caused an outcome.</p>
        </>
      )}
    </section>
  );
}
