import { isAxiosError } from "axios";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, CircleAlert } from "lucide-react";
import { useSetPageTitle } from "@/components/layout/pageTitle";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDateTime } from "@/lib/dates";
import { ActionNotice, type ActionResult } from "../components/ActionNotice";
import { GenomicVariantTable } from "../components/GenomicVariantTable";
import { StagedVariantTable } from "../components/StagedVariantTable";
import { useAnnotateClinVar, useGeneDrugInteractions, useGenomicUpload, useImportToOmop, useMatchPersons } from "../hooks/useGenomics";
import type { GenomicParseSummary } from "../types";

function plural(count: number, noun: string): string {
  return `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;
}

function ParseSummary({ parse }: { parse: GenomicParseSummary | null | undefined }) {
  const errors = Array.isArray(parse?.errors) ? parse.errors : [];
  const notes = [
    parse?.skipped ? plural(parse.skipped, "skipped row") : "",
    parse?.duplicates ? plural(parse.duplicates, "duplicate") : "",
    errors.length ? plural(errors.length, "parse error") : "",
  ].filter(Boolean);
  if (notes.length === 0) return null;
  return (
    <div className="notice notice-warning" role="status" data-testid="upload-parse-summary">
      <AlertTriangle size={16} aria-hidden="true" />
      <div>
        <p><strong>Not everything in the file was read:</strong> {notes.join(", ")}.</p>
        {errors.length > 0 && <ul className="mono max-h-40 overflow-y-auto">{errors.map((e, i) => <li key={`${i}-${e}`}>{e}</li>)}</ul>}
      </div>
    </div>
  );
}

export default function UploadDetailPage() {
  const uploadId = Number(useParams<{ id: string }>().id);
  const navigate = useNavigate();
  const [result, setResult] = useState<ActionResult | null>(null);
  const { data: upload, isLoading, isError, isFetching, refetch } = useGenomicUpload(uploadId);
  const { data: interactions } = useGeneDrugInteractions();
  const match = useMatchPersons();
  const importOmop = useImportToOmop();
  const annotate = useAnnotateClinVar();
  useSetPageTitle(upload?.filename);

  if (isLoading) return <div className="skeleton skeleton-card" role="status" aria-label="Loading upload details" />;
  if (isError || !upload) {
    return (
      <div className="stack">
        <QueryErrorState message="Unable to load this upload. Please try again." onRetry={() => void refetch()} isRetrying={isFetching} />
        <p><Link className="link" to="/genomics?tab=uploads">Back to uploads</Link></p>
      </div>
    );
  }

  const failed = (error: unknown) => setResult({ tone: "critical", text: apiErrorMessage(error, "The action was not completed. Try again.") });
  const busy = match.isPending || importOmop.isPending || annotate.isPending;
  const awaiting = upload.review_required ?? upload.unmapped_variants ?? 0;

  const runMatch = () => {
    setResult(null);
    match.mutate(uploadId, {
      onSuccess: ({ result: r }) => setResult({
        tone: r.review_required > 0 || r.unmatched > 0 ? "warning" : "done",
        text: `Matched ${r.matched.toLocaleString()} of ${plural(r.candidates, "variant")} to a patient. ${r.review_required.toLocaleString()} still need review.`,
      }),
      onError: failed,
    });
  };
  const runImport = () => {
    setResult(null);
    importOmop.mutate(uploadId, {
      onSuccess: ({ result: r }) => setResult({ tone: r.errors.length > 0 ? "warning" : "done", text: `${plural(r.written, "variant")} added to the patient record, ${r.skipped.toLocaleString()} skipped.` }),
      onError: failed,
    });
  };
  const runAnnotation = () => {
    setResult(null);
    annotate.mutate(uploadId, {
      onSuccess: ({ result: r }) => setResult({ tone: r.annotated > 0 ? "done" : "warning", text: `${plural(r.annotated, "variant")} annotated from ClinVar, ${r.missing_reference.toLocaleString()} without a ClinVar entry.` }),
      onError: (error) => {
        // The server answers 503 while its ClinVar reference is empty; trying again would not help.
        if (isAxiosError(error) && error.response?.status === 503) setResult({ tone: "warning", text: "The ClinVar reference is empty. Load it under Genomics, ClinVar reference, then annotate again." });
        else failed(error);
      },
    });
  };

  return (
    <div className="stack">
      <header className="page-header">
        <div>
          <h1 className="page-title break-all">{upload.filename}</h1>
          <p className="page-subtitle">
            {upload.file_format.replace("_", " ").toUpperCase()}, {upload.genome_build ?? "unknown build"}{upload.sample_id ? `, sample ${upload.sample_id}` : ""}. Uploaded {formatDateTime(upload.created_at)}{upload.creator ? ` by ${upload.creator.name}` : ""}.
          </p>
        </div>
        <div className="page-actions">
          <StateBadge value={upload.status} />
          {upload.status === "imported" && <button type="button" className="btn btn-secondary" disabled={busy} onClick={runAnnotation}>{annotate.isPending ? "Annotating" : "Annotate from ClinVar"}</button>}
          {(upload.status === "mapped" || upload.status === "review") && <button type="button" className="btn btn-secondary" disabled={busy} onClick={runMatch}>{match.isPending ? "Matching" : "Match persons"}</button>}
          {upload.status === "mapped" && <button type="button" className="btn btn-primary" disabled={busy} onClick={runImport}>{importOmop.isPending ? "Importing" : "Import to OMOP"}</button>}
          <button type="button" className="btn btn-ghost" onClick={() => navigate("/genomics?tab=uploads")}>All uploads</button>
        </div>
      </header>

      <div className="figures">
        <div className="figure"><span className="figure-value">{(upload.total_variants ?? 0).toLocaleString()}</span><span className="figure-label">Variants read</span></div>
        <div className="figure"><span className="figure-value">{(upload.mapped_variants ?? 0).toLocaleString()}</span><span className="figure-label">Matched to a patient</span></div>
        <div className="figure"><span className="figure-value">{awaiting.toLocaleString()}</span><span className="figure-label">Need review</span></div>
      </div>

      <ActionNotice result={result} />
      {upload.error_message && <div className="notice notice-critical" role="alert"><CircleAlert size={16} aria-hidden="true" /><p><strong>The file could not be read:</strong> {upload.error_message}</p></div>}
      {upload.status === "review" && (
        <div className="notice notice-warning" role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <p><strong>Review required:</strong> {plural(awaiting, "variant")} could not be matched to a patient. Check that the sample ID is the patient's MRN, then match again. Import opens once every variant is matched.</p>
        </div>
      )}
      <ParseSummary parse={upload.last_result?.parse} />

      {upload.status === "parsing" || upload.status === "pending"
        ? <p className="row-meta" role="status">Reading the file. This page updates by itself.</p>
        : upload.status !== "imported"
          ? <StagedVariantTable uploadId={uploadId} />
          : <GenomicVariantTable uploadId={uploadId} title="Variants in this file" interactions={interactions ?? []} />}
    </div>
  );
}
