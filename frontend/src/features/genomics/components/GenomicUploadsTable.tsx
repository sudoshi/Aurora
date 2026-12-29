import { Link, useNavigate } from "react-router-dom";
import {
  FileText,
  Loader2,
  AlertCircle,
  FlaskConical,
  Trash2,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { GenomicUpload, PaginatedResponse, UploadStatus } from "../types";

const STATUS_BADGE: Record<UploadStatus, string> = {
  pending: "bg-[#1C1C48] text-[#B4BAC8]",
  parsing: "bg-blue-400/15 text-blue-400",
  mapped: "bg-[#2DD4BF]/15 text-[#2DD4BF]",
  review: "bg-amber-400/15 text-amber-400",
  imported: "bg-[#2DD4BF]/20 text-[#2DD4BF]",
  failed: "bg-[#F0607A]/15 text-[#F0607A]",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

interface GenomicUploadsTableProps {
  uploadsPage?: PaginatedResponse<GenomicUpload>;
  isLoading: boolean;
  pageNum: number;
  onPageChange: (nextPage: number) => void;
  currentUserId?: number;
  isAdminUser: boolean;
  annotatingId: number | null;
  isAnnotating: boolean;
  onAnnotate: (upload: GenomicUpload) => void;
  onRequestDelete: (upload: GenomicUpload) => void;
}

export function GenomicUploadsTable({
  uploadsPage,
  isLoading,
  pageNum,
  onPageChange,
  currentUserId,
  isAdminUser,
  annotatingId,
  isAnnotating,
  onAnnotate,
  onRequestDelete,
}: GenomicUploadsTableProps) {
  const navigate = useNavigate();
  const uploads = uploadsPage?.data ?? [];

  return (
    <div className="rounded-lg border border-[#1C1C48] bg-[#10102A]">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-[#1C1C48]">
        <FileText size={14} className="text-[var(--text-muted)]" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-[#E8ECF4]">Recent Uploads</h2>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 size={22} className="animate-spin text-[#2DD4BF]" aria-label="Loading uploads" />
        </div>
      ) : uploads.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-[var(--text-muted)]">
          <FlaskConical size={36} className="mb-3 opacity-40" aria-hidden="true" />
          <p className="text-sm font-medium text-[#B4BAC8]">No variant files uploaded yet</p>
          <p className="text-xs mt-1">
            Upload a VCF, MAF, CSV/TSV, or FHIR Genomics file to begin genomic analysis
          </p>
        </div>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#1C1C48]">
                {["Filename", "Format", "Genome", "Variants", "Status", "Uploaded", "Actions"].map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className="relative px-4 py-2.5 text-left text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider"
                  >
                    {h === "Actions" ? <span className="sr-only">Actions</span> : h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#16163A]">
              {uploads.map((upload: GenomicUpload) => {
                const ownerId = upload.uploaded_by ?? upload.created_by;
                const canDelete =
                  currentUserId == null ||
                  isAdminUser ||
                  (ownerId != null && ownerId === currentUserId);
                const parse = upload.last_result?.parse;
                const skipped = parse?.skipped ?? 0;
                const errCount = Array.isArray(parse?.errors) ? parse.errors.length : 0;
                const parseParts: string[] = [];
                if (skipped > 0) parseParts.push(`${skipped} skipped`);
                if (errCount > 0) {
                  parseParts.push(`${errCount} parse error${errCount === 1 ? "" : "s"}`);
                }

                return (
                  <tr
                    key={upload.id}
                    className="hover:bg-[#16163A] cursor-pointer transition-colors"
                    onClick={() => navigate(`/genomics/uploads/${upload.id}`)}
                  >
                    <td className="px-4 py-3 font-mono text-xs text-[#B4BAC8] max-w-xs truncate">
                      <Link
                        to={`/genomics/uploads/${upload.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="hover:text-[#2DD4BF] transition-colors"
                      >
                        {upload.filename}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-[var(--text-muted)] uppercase text-xs">
                      {upload.file_format}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-muted)] text-xs">
                      {upload.genome_build ?? "Unknown"}
                    </td>
                    <td className="px-4 py-3 text-[#B4BAC8] text-sm">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{(upload.total_variants ?? 0).toLocaleString()}</span>
                        {upload.status === "failed" && upload.error_message && (
                          <span title={upload.error_message}>
                            <AlertCircle className="inline text-[#F0607A] w-3 h-3" aria-hidden="true" />
                          </span>
                        )}
                        {parseParts.length > 0 && (
                          <span
                            title={
                              Array.isArray(parse?.errors) && parse.errors.length > 0
                                ? parse.errors.join("; ")
                                : undefined
                            }
                            className="inline-block rounded-full bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300"
                          >
                            {parseParts.join(", ")}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        title={
                          upload.status === "review"
                            ? `${(upload.review_required ?? upload.unmapped_variants ?? 0).toLocaleString()} variant(s) require review before OMOP import`
                            : undefined
                        }
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-medium ${STATUS_BADGE[upload.status] ?? STATUS_BADGE.pending}`}
                      >
                        {upload.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--text-muted)] text-xs">
                      {new Date(upload.created_at).toLocaleDateString()}{" "}
                      <span className="text-[var(--text-ghost)]">
                        ({formatBytes(upload.file_size_bytes)})
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onAnnotate(upload);
                          }}
                          disabled={isAnnotating}
                          aria-label={`Annotate ${upload.filename} with ClinVar`}
                          title="Annotate variants with ClinVar significance"
                          className="p-1 rounded text-[var(--text-muted)] hover:text-[#2DD4BF] hover:bg-[#2DD4BF]/10 transition-colors disabled:opacity-30"
                        >
                          {isAnnotating && annotatingId === upload.id ? (
                            <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                          ) : (
                            <Sparkles size={13} aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={!canDelete}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!canDelete) return;
                            onRequestDelete(upload);
                          }}
                          aria-label={`Delete ${upload.filename}`}
                          className="p-1 rounded text-[var(--text-muted)] hover:text-[#F0607A] hover:bg-[#F0607A]/10 transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:text-[var(--text-muted)] disabled:hover:bg-transparent"
                          title={
                            canDelete
                              ? "Delete upload"
                              : "Only the uploader or an administrator can delete this upload"
                          }
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {uploadsPage && uploadsPage.last_page > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-[#1C1C48] text-xs text-[var(--text-muted)]">
              <span>
                {(uploadsPage.total ?? 0).toLocaleString()} uploads · page {uploadsPage.current_page} of{" "}
                {uploadsPage.last_page}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={pageNum <= 1}
                  onClick={() => onPageChange(Math.max(1, pageNum - 1))}
                  aria-label="Previous uploads page"
                  className="inline-flex items-center gap-1 rounded border border-[#222256] bg-[#10102A] px-2.5 py-1 text-xs text-[#B4BAC8] hover:text-[#E8ECF4] disabled:opacity-40"
                >
                  <ChevronLeft size={14} aria-hidden="true" /> Prev
                </button>
                <button
                  type="button"
                  disabled={pageNum >= uploadsPage.last_page}
                  onClick={() => onPageChange(Math.min(uploadsPage.last_page, pageNum + 1))}
                  aria-label="Next uploads page"
                  className="inline-flex items-center gap-1 rounded border border-[#222256] bg-[#10102A] px-2.5 py-1 text-xs text-[#B4BAC8] hover:text-[#E8ECF4] disabled:opacity-40"
                >
                  Next <ChevronRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
