import type { GeneDrugInteraction } from "../types";
import { humanize } from "@/lib/dates";
import { EvidenceBadge } from "./EvidenceBadge";

/** Drugs the reference tables associate with a gene. They describe the gene, not this patient. */
export function DrugAssociationList({ interactions }: { interactions: GeneDrugInteraction[] }) {
  return (
    <ul className="rows">
      {interactions.map((i) => (
        <li key={i.id} className="row flex-wrap">
          <span className="row-main">
            <span className="row-title">{i.drug}</span>
            <span className="row-meta">{humanize(i.relationship)}{i.drug_class ? `, ${i.drug_class}` : ""}</span>
          </span>
          <EvidenceBadge evidenceLevel={i.evidence_level} source={i.source} lastVerifiedAt={i.last_verified_at} />
        </li>
      ))}
    </ul>
  );
}
