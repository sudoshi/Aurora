import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { formatDate, humanize, parseClinicalDate } from "@/lib/dates";
import type { DrugExposure, VariantDrugCorrelation } from "../types";

interface TreatmentTimelineProps {
  drugExposures: DrugExposure[];
  correlations: VariantDrugCorrelation[];
}

interface DrugCourse {
  name: string;
  courses: DrugExposure[];
  correlation: VariantDrugCorrelation | undefined;
}

/** One entry per drug. Recorded names often carry a dose, so a drug matches when its name starts with the reference name. */
function groupByDrug(exposures: DrugExposure[], correlations: VariantDrugCorrelation[]): DrugCourse[] {
  const names = [...new Map(exposures.map((d) => [d.drug_name.toLowerCase(), d.drug_name])).values()];
  return names.map((name) => ({
    name,
    courses: exposures.filter((d) => d.drug_name.toLowerCase() === name.toLowerCase()),
    correlation: correlations.find((c) => c.patient_exposed && `${name.toLowerCase()} `.startsWith(`${c.drug_name.toLowerCase()} `)),
  }));
}

const describe = (d: DrugExposure) => `${formatDate(d.start_date)} to ${d.end_date ? formatDate(d.end_date) : "present"}`;

export function TreatmentTimeline({ drugExposures, correlations }: TreatmentTimelineProps) {
  const [open, setOpen] = useState(false);
  // Read once, so the bars of open-ended courses keep still between renders.
  const [now] = useState(() => Date.now());
  if (drugExposures.length === 0) return null;

  const drugs = groupByDrug(drugExposures, correlations);
  const starts = drugExposures.flatMap((d) => (d.start_date ? [parseClinicalDate(d.start_date).getTime()] : []));
  const ends = drugExposures.map((d) => (d.end_date ? parseClinicalDate(d.end_date).getTime() : now));
  const first = Math.min(...starts, ...ends);
  const last = Math.max(...starts, ...ends);
  const span = last - first || 1;
  const place = (d: DrugExposure) => {
    const from = d.start_date ? parseClinicalDate(d.start_date).getTime() : first;
    const to = d.end_date ? parseClinicalDate(d.end_date).getTime() : now;
    const width = Math.max(((to - from) / span) * 100, 0.8);
    return { left: `${Math.min(((from - first) / span) * 100, 100 - width)}%`, width: `${width}%` };
  };

  return (
    <section>
      <div className="section-head">
        <h3 className="section-title">Treatment history</h3>
        <span className="section-note">{drugs.length} {drugs.length === 1 ? "drug" : "drugs"}, {drugs.filter((d) => d.correlation).length} with genomic interactions</span>
        <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />} {open ? "Hide" : "Show"}<span className="sr-only"> treatment history</span>
        </button>
      </div>
      {open && (
        <div className="panel">
          {drugs.map(({ name, courses, correlation }) => (
            <div key={name} className="exposure">
              <span>{name}</span>
              <span className="exposure-track" aria-hidden="true">
                {courses.map((d, i) => <span key={i} className="exposure-bar" style={place(d)} title={describe(d)} />)}
              </span>
              <span className="row-meta">
                {courses.map(describe).join("; ")}
                {correlation && `. ${correlation.gene_symbol}: ${humanize(correlation.relationship).toLowerCase()}, level ${correlation.evidence_level}`}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
