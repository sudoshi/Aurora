import { apiErrorMessage } from "@/lib/api-error";
import { formatDateTime } from "@/lib/dates";
import { useCanonicalizeVariant } from "../hooks/useGenomics";

/** Looks the variant up in public registries and stores its ClinVar call as the baseline for reanalysis. */
export function CanonicalIdentifiers({ variantId }: { variantId: number }) {
  const canonicalize = useCanonicalizeVariant();
  const ids = canonicalize.data;
  const found = ids ? [
    ["ClinGen allele", ids.caid], ["ClinVar variation", ids.clinvar_variation_id], ["dbSNP", ids.dbsnp_rs], ["GA4GH VRS", ids.vrs_id],
    ["Baseline call", ids.baseline_significance], ["Review status", ids.baseline_review_status],
  ].filter((entry): entry is [string, string] => Boolean(entry[1])) : [];

  return (
    <section className="panel">
      <h4 className="subhead">Reanalysis tracking</h4>
      <p className="row-meta mb-2">
        Resolve the identifiers of this variant and store its current ClinVar call. Aurora raises an alert when that call changes.
      </p>
      {ids && (
        <div role="status" className="neo-well record-well mb-2">
          {found.length > 0
            ? <dl className="definition">{found.map(([label, value]) => <div key={label} className="contents"><dt>{label}</dt><dd className="mono">{value}</dd></div>)}</dl>
            : <p>Checked {formatDateTime(ids.baselined_at)}. No registry match was found, so changes cannot be tracked yet. A match needs a genome build with a position, or a full HGVS expression.</p>}
        </div>
      )}
      {canonicalize.isError && <p className="form-error mb-2" role="alert">{apiErrorMessage(canonicalize.error, "The identifiers could not be resolved. Try again.")}</p>}
      <button type="button" className="btn btn-secondary btn-sm" disabled={canonicalize.isPending} onClick={() => canonicalize.mutate(variantId)}>
        {canonicalize.isPending ? "Resolving" : ids ? "Resolve again" : "Resolve identifiers"}
      </button>
    </section>
  );
}
