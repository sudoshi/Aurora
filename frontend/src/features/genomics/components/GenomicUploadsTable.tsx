import { Link } from "react-router-dom";
import { Trash2 } from "lucide-react";
import { StateBadge } from "@/components/ui/StateBadge";
import { formatDate } from "@/lib/dates";
import type { GenomicUpload, PaginatedResponse } from "../types";
import { Pager } from "./Pager";

function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/** "2 skipped, 1 parse error, 1 duplicate", or an empty string when the file was read whole. */
function parseNotes(upload: GenomicUpload): string {
  const parse = upload.last_result?.parse;
  const errors = Array.isArray(parse?.errors) ? parse.errors.length : 0;
  return [
    parse?.skipped ? `${parse.skipped} skipped` : "",
    errors ? `${errors} parse error${errors === 1 ? "" : "s"}` : "",
    parse?.duplicates ? `${parse.duplicates} duplicate${parse.duplicates === 1 ? "" : "s"}` : "",
  ].filter(Boolean).join(", ");
}

interface GenomicUploadsTableProps {
  uploadsPage?: PaginatedResponse<GenomicUpload>;
  isLoading: boolean;
  onPageChange: (page: number) => void;
  currentUserId?: number;
  isAdminUser: boolean;
  annotatingId: number | null;
  onAnnotate: (upload: GenomicUpload) => void;
  onRequestDelete: (upload: GenomicUpload) => void;
  onUpload: () => void;
}

export function GenomicUploadsTable({ uploadsPage, isLoading, onPageChange, currentUserId, isAdminUser, annotatingId, onAnnotate, onRequestDelete, onUpload }: GenomicUploadsTableProps) {
  if (isLoading) return <div className="skeleton skeleton-card" role="status" aria-label="Loading uploads" />;
  const uploads = uploadsPage?.data ?? [];
  if (uploads.length === 0) {
    return (
      <div className="empty-state">
        <p className="empty-title">No variant files yet</p>
        <p className="empty-message">Upload a VCF, MAF, CSV, TSV or FHIR Genomics file. Aurora reads the variants, matches them to patients and adds them to the record.</p>
        <button type="button" className="btn btn-primary" onClick={onUpload}>Upload variants</button>
      </div>
    );
  }

  return (
    <div className="panel panel-flush">
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Uploaded files">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">File</th><th scope="col">Genome build</th><th scope="col" className="right">Variants</th>
              <th scope="col">Status</th><th scope="col">Uploaded</th><th scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {uploads.map((upload) => {
              const owner = upload.uploaded_by ?? upload.created_by;
              const canDelete = currentUserId == null || isAdminUser || owner === currentUserId;
              const notes = parseNotes(upload);
              return (
                <tr key={upload.id}>
                  <td className="variant-cell">
                    <Link className="link" to={`/genomics/uploads/${upload.id}`}>{upload.filename}</Link>
                    <span className="row-meta">{upload.file_format.replace("_", " ").toUpperCase()}, {formatBytes(upload.file_size_bytes)}</span>
                  </td>
                  <td>{upload.genome_build ?? "Unknown"}</td>
                  <td className="right">{(upload.total_variants ?? 0).toLocaleString()}{notes && <span className="row-meta is-incomplete">{notes}</span>}</td>
                  <td><StateBadge value={upload.status} /></td>
                  <td>{formatDate(upload.created_at)}</td>
                  <td className="right">
                    <button type="button" className="btn btn-ghost btn-sm" disabled={annotatingId !== null || upload.status !== "imported"}
                      title={upload.status === "imported" ? "Copy ClinVar classifications to these variants" : "Import the variants first"} aria-label={`Annotate ${upload.filename} with ClinVar`} onClick={() => onAnnotate(upload)}>
                      {annotatingId === upload.id ? "Annotating" : "Annotate"}
                    </button>
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" disabled={!canDelete} aria-label={`Delete ${upload.filename}`}
                      title={canDelete ? "Delete upload" : "Only the uploader or an administrator can delete this upload"} onClick={() => onRequestDelete(upload)}>
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pager page={uploadsPage?.current_page ?? 1} lastPage={uploadsPage?.last_page ?? 1} total={uploadsPage?.total ?? 0} noun="uploads" onChange={onPageChange} />
    </div>
  );
}
