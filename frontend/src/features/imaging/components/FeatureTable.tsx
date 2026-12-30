import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { humanize } from "@/lib/dates";
import type { ImagingFeature } from "../types";
import { FEATURE_TYPE_NAMES, bodyPartName, formatValue } from "../lib/labels";

function valueOf(f: ImagingFeature): string {
  if (f.value_as_number !== null) return `${formatValue(f.value_as_number)} ${f.unit_source_value ?? ""}`.trim();
  return f.value_as_string ?? f.feature_source_value ?? "Not recorded";
}

/** With `nameOf`, each row also says which patient and study it came from. */
export function FeatureTable({ features, nameOf }: { features: ImagingFeature[]; nameOf?: (id: number | null) => string }) {
  return (
    <div className="panel panel-flush table-wrap" tabIndex={0} role="region" aria-label="Imaging features">
      <table className="data-table">
        <thead><tr><th scope="col">Feature</th><th scope="col">Value</th><th scope="col">Type</th><th scope="col">Body site</th><th scope="col" className="right">Confidence</th><th scope="col">Made by</th>{nameOf && <th scope="col">Study</th>}</tr></thead>
        <tbody>
          {features.map((f) => (
            <tr key={f.id}>
              <td className="strong">{f.feature_name}{f.requires_review && <> <Badge variant="accent">Needs review</Badge></>}{f.value_concept_id && <span className="row-meta">OMOP concept {f.value_concept_id}</span>}</td>
              <td>{valueOf(f)}</td>
              <td>{FEATURE_TYPE_NAMES[f.feature_type] ?? humanize(f.feature_type)}</td>
              <td>{bodyPartName(f.body_site)}</td>
              <td className="num right">{f.confidence === null ? "Not given" : `${Math.round(f.confidence * 100)}%`}</td>
              <td>{f.algorithm_name ?? "Not recorded"}</td>
              {nameOf && <td>{f.study_id ? <Link className="link" to={`/imaging/studies/${f.study_id}`}>{nameOf(f.person_id)}</Link> : nameOf(f.person_id)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
