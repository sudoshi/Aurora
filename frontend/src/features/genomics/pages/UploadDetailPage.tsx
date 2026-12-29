import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Dna,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
  UserCheck,
  DatabaseZap,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getUpload } from "../api/genomicsApi";
import { useGenomicVariants, useMatchPersons, useImportToOmop } from "../hooks/useGenomics";
import type { GenomicVariant, UploadStatus } from "../types";
import { QueryErrorState } from "@/components/ui/QueryErrorState";

const STATUS_COLOR: Record<UploadStatus, string> = {
  pending: "text-[#7A8298]",
  parsing: "text-blue-400",
  mapped: "text-[#2DD4BF]",
  review: "text-amber-400",
  imported: "text-[#2DD4BF]",
  failed: "text-[#F0607A]",
};

const MAPPING_BADGE: Record<string, string> = {
  mapped: "bg-[#2DD4BF]/15 text-[#2DD4BF]",
  review: "bg-amber-400/15 text-amber-400",
  unmapped: "bg-[#1C1C48] text-[var(--text-muted)]",
};

const CLINVAR_COLOR: Record<string, string> = {
  Pathogenic: "text-[#F0607A]",
  "Likely pathogenic": "text-orange-400",
  "Uncertain significance": "text-amber-400",
  "Likely benign": "text-blue-400",
  Benign: "text-[#2DD4BF]",
};

function apiErrorMessage(error: unknown): string {
  const maybe = error as {
    response?: { status?: number; data?: { message?: string } };
  };
  const status = maybe.response?.status;
  if (status === 403) {
    return "You do not have permission to perform this action on this upload.";
  }
  if (status && status >= 400 && status < 500 && typeof maybe.response?.data?.message === "string") {
    return maybe.response.data.message;
  }
  return "Action could not be completed. Please try again.";
}

export default function UploadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const uploadId = Number(id);
  const [actionNotice, setActionNotice] = useState<{
    type: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  const {
    data: upload,
    isLoading: uploadLoading,
    isError: uploadError,
    isFetching: uploadFetching,
    refetch: refetchUpload,
  } = useQuery({
    queryKey: ["genomics", "uploads", uploadId],
    queryFn: () => getUpload(uploadId),
    enabled: !!uploadId,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "parsing" || status === "pending" ? 3000 : false;
    },
  });

  const matchPersons = useMatchPersons();
  const importOmop = useImportToOmop();

  const {
    data: variantsPage,
    isLoading: variantsLoading,
    isError: variantsError,
    isFetching: variantsFetching,
    refetch: refetchVariants,
  } = useGenomicVariants({
    upload_id: uploadId,
    per_page: 100,
  });

  const variants = variantsPage?.data ?? [];
  const canMatch = upload?.status === "mapped" || upload?.status === "review";
  const canImport = upload?.status === "mapped";
  const noticeClass =
    actionNotice?.type === "success"
      ? "border-[#2DD4BF]/30 bg-[#2DD4BF]/10 text-[#2DD4BF]"
      : actionNotice?.type === "warning"
        ? "border-amber-400/30 bg-amber-400/10 text-amber-300"
        : "border-[#F0607A]/30 bg-[#F0607A]/10 text-[#F0607A]";

  if (uploadLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-[var(--text-muted)]">
        <Loader2 size={24} className="animate-spin text-[#2DD4BF]" aria-hidden="true" />
        <span>Loading upload details...</span>
      </div>
    );
  }

  if (uploadError) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate("/genomics")}
          className="inline-flex items-center gap-1.5 text-sm text-[#7A8298] hover:text-[#E8ECF4] transition-colors"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Back to Genomics
        </button>
        <QueryErrorState
          message="Unable to load genomic upload status. Please try again."
          onRetry={() => void refetchUpload()}
          isRetrying={uploadFetching}
        />
      </div>
    );
  }

  if (!upload) {
    return (
      <div className="flex items-center justify-center py-24 text-[#7A8298]">
        Upload not found
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Back nav */}
      <button
        type="button"
        onClick={() => navigate("/genomics")}
        className="inline-flex items-center gap-1.5 text-sm text-[#7A8298] hover:text-[#E8ECF4] transition-colors"
      >
        <ArrowLeft size={14} />
        Back to Genomics
      </button>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-9 h-9 rounded-md bg-[#A78BFA]/12 flex-shrink-0">
            <Dna size={18} style={{ color: "#A78BFA" }} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#E8ECF4] font-mono">{upload.filename}</h1>
            <div className="flex items-center gap-2 text-sm text-[#7A8298] mt-0.5">
              <span className="uppercase text-xs">{upload.file_format}</span>
              <span>-- {upload.genome_build ?? "Unknown build"}</span>
              {upload.sample_id && <span>-- {upload.sample_id}</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canMatch && (
            <>
              <button
                type="button"
                onClick={() => {
                  setActionNotice(null);
                  matchPersons.mutate(uploadId, {
                    onSuccess: ({ result }) => {
                      setActionNotice({
                        type: result.review_required > 0 || result.unmatched > 0 ? "warning" : "success",
                        text: `Matched ${result.matched.toLocaleString()} of ${result.candidates.toLocaleString()} staged variants; ${result.review_required.toLocaleString()} require review.`,
                      });
                    },
                    onError: (error) => {
                      setActionNotice({ type: "error", text: apiErrorMessage(error) });
                    },
                  });
                }}
                disabled={matchPersons.isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#222256] bg-[#10102A] px-3 py-2 text-xs font-medium text-[#7A8298] hover:text-[#B4BAC8] hover:border-[#2A2A60] disabled:opacity-50 transition-colors"
              >
                {matchPersons.isPending ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <UserCheck size={12} />
                )}
                Match Persons
              </button>
              {canImport && (
              <button
                type="button"
                onClick={() => {
                  setActionNotice(null);
                  importOmop.mutate(uploadId, {
                    onSuccess: ({ result }) => {
                      setActionNotice({
                        type: result.errors.length > 0 ? "warning" : "success",
                        text: `Imported ${result.written.toLocaleString()} variants; ${result.skipped.toLocaleString()} skipped.`,
                      });
                    },
                    onError: (error) => {
                      setActionNotice({ type: "error", text: apiErrorMessage(error) });
                    },
                  });
                }}
                disabled={importOmop.isPending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] px-3 py-2 text-xs font-medium text-[#0A0A18] hover:bg-[#26B8A5] disabled:opacity-50 transition-colors"
              >
                {importOmop.isPending ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <DatabaseZap size={12} />
                )}
                Import to OMOP
              </button>
              )}
            </>
          )}
          <div className={`flex items-center gap-1.5 text-sm font-medium ${STATUS_COLOR[upload.status]}`}>
            {upload.status === "parsing" ? (
              <Loader2 size={14} className="animate-spin" />
            ) : upload.status === "failed" ? (
              <AlertCircle size={14} />
            ) : upload.status === "mapped" || upload.status === "imported" ? (
              <CheckCircle2 size={14} />
            ) : (
              <Clock size={14} />
            )}
            {upload.status}
          </div>
        </div>
      </div>

      {/* Error banner */}
      {upload.error_message && (
        <div
          role="alert"
          className="rounded-lg border border-[#F0607A]/30 bg-[#F0607A]/10 p-4 text-[#F0607A] text-sm"
        >
          <strong>Parse error:</strong> {upload.error_message}
        </div>
      )}

      {/* Review banner */}
      {upload.status === "review" && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0 text-amber-400" aria-hidden="true" />
          <div>
            <strong className="text-amber-300">Review required:</strong>{" "}
            {(upload.review_required ?? upload.unmapped_variants ?? 0).toLocaleString()} staged variant(s) are unmatched or require patient verification before importing to OMOP. Run <strong>Match Persons</strong> after confirming sample or patient identifiers.
          </div>
        </div>
      )}

      {/* Parse summary (preserved across all stages, including imported) */}
      {(() => {
        const parse = upload.last_result?.parse;
        if (!parse) return null;
        const skipped = parse.skipped ?? 0;
        const duplicates = parse.duplicates ?? 0;
        const parseErrors = Array.isArray(parse.errors) ? parse.errors : [];
        if (skipped === 0 && duplicates === 0 && parseErrors.length === 0) return null;

        return (
          <div
            role="status"
            data-testid="upload-parse-summary"
            className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200 space-y-2"
          >
            <div className="flex flex-wrap items-center gap-3">
              <strong className="text-amber-300">Parse summary:</strong>
              {skipped > 0 && (
                <span>
                  <strong className="font-['IBM_Plex_Mono',monospace]">{skipped.toLocaleString()}</strong> skipped row{skipped === 1 ? "" : "s"}
                </span>
              )}
              {duplicates > 0 && (
                <span>
                  <strong className="font-['IBM_Plex_Mono',monospace]">{duplicates.toLocaleString()}</strong> duplicate{duplicates === 1 ? "" : "s"}
                </span>
              )}
              {parseErrors.length > 0 && (
                <span>
                  <strong className="font-['IBM_Plex_Mono',monospace]">{parseErrors.length.toLocaleString()}</strong> parse error{parseErrors.length === 1 ? "" : "s"}
                </span>
              )}
            </div>
            {parseErrors.length > 0 && (
              <ul className="list-disc pl-5 space-y-1 text-xs text-amber-100/90 max-h-40 overflow-y-auto">
                {parseErrors.map((err, idx) => (
                  <li key={`${idx}-${err}`} className="font-mono">
                    {err}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })()}

      {actionNotice && (
        <div
          role={actionNotice.type === "error" ? "alert" : "status"}
          className={`rounded-lg border p-4 text-sm ${noticeClass}`}
        >
          {actionNotice.text}
        </div>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Total Variants", value: (upload.total_variants ?? 0).toLocaleString(), color: "#A78BFA" },
          { label: "OMOP Mapped", value: (upload.mapped_variants ?? 0).toLocaleString(), color: "#2DD4BF" },
          { label: "Needs Review", value: (upload.review_required ?? 0).toLocaleString(), color: "#F59E0B" },
        ].map((c) => (
          <div key={c.label} className="rounded-lg border border-[#1C1C48] bg-[#10102A] px-4 py-3">
            <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider mb-1">{c.label}</p>
            <p
              className="text-2xl font-semibold font-['IBM_Plex_Mono',monospace]"
              style={{ color: c.color }}
            >
              {c.value}
            </p>
          </div>
        ))}
      </div>

      {/* Variants table */}
      <div className="rounded-lg border border-[#1C1C48] bg-[#10102A]">
        <div className="px-4 py-3 border-b border-[#1C1C48] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#E8ECF4]">Variants</h2>
          <span className="text-xs text-[var(--text-muted)]">{(variants.length ?? 0).toLocaleString()} shown</span>
        </div>

        {variantsLoading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--text-muted)]">
            <Loader2 size={20} className="animate-spin text-[#2DD4BF]" aria-hidden="true" />
            <span>Loading parsed variants...</span>
          </div>
        ) : variantsError ? (
          <div className="p-4">
            <QueryErrorState
              compact
              message="Unable to load variants for this upload."
              onRetry={() => void refetchVariants()}
              isRetrying={variantsFetching}
            />
          </div>
        ) : variants.length === 0 ? (
          <div className="text-center py-12 text-[#7A8298] text-sm">
            {upload.status === "parsing"
              ? "Parsing in progress..."
              : upload.status === "review"
                ? "Variants are awaiting review and person matching before OMOP import."
                : "No variants available"}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#1C1C48]">
                  {["Gene", "Variant", "HGVS", "Type", "Zygosity", "AF", "ClinVar", "OMOP"].map((h) => (
                    <th
                      key={h}
                      className="px-4 py-2.5 text-left text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#16163A]">
                {variants.map((v: GenomicVariant) => (
                  <tr key={v.id} className="hover:bg-[#16163A] transition-colors">
                    <td className="px-4 py-2.5 font-semibold text-[#A78BFA]">{v.gene_symbol ?? "\u2014"}</td>
                    <td className="px-4 py-2.5 font-mono text-[#B4BAC8]">
                      {[
                        v.chromosome
                          ? v.position != null
                            ? `${v.chromosome}:${v.position}`
                            : v.chromosome
                          : null,
                        v.reference_allele || v.alternate_allele
                          ? `${v.reference_allele ?? "?"}\u2192${v.alternate_allele ?? "?"}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" ") || "\u2014"}
                    </td>
                    <td
                      className="px-4 py-2.5 font-mono text-[#7A8298] max-w-[180px] truncate"
                      title={v.hgvs_p ?? v.hgvs_c ?? ""}
                    >
                      {v.hgvs_p ?? v.hgvs_c ?? "\u2014"}
                    </td>
                    <td className="px-4 py-2.5 text-[#7A8298]">{v.variant_type ?? "\u2014"}</td>
                    <td className="px-4 py-2.5 text-[#7A8298]">{v.zygosity ?? "\u2014"}</td>
                    <td className="px-4 py-2.5 text-[#7A8298]">
                      {v.allele_frequency != null
                        ? (v.allele_frequency * 100).toFixed(1) + "%"
                        : "\u2014"}
                    </td>
                    <td className="px-4 py-2.5">
                      {v.clinvar_significance ? (
                        <span
                          className={`text-xs font-medium ${
                            CLINVAR_COLOR[v.clinvar_significance] ?? "text-[#7A8298]"
                          }`}
                        >
                          {v.clinvar_significance}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">{"\u2014"}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                          MAPPING_BADGE[v.mapping_status] ?? MAPPING_BADGE.unmapped
                        }`}
                      >
                        {v.mapping_status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
