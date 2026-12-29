import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Loader2, FolderInput } from "lucide-react";
import {
  useImagingStudies,
  useImportLocalDicom,
  useIndexFromDicomweb,
} from "../hooks/useImaging";
import type { ImagingStudy } from "../types";
import { ModalityBadge, StudyStatusBadge } from "./ImagingStatsBar";
import { isSyntheticBeta } from "@/lib/syntheticBeta";

function LocalImportPanel() {
  const syntheticBeta = isSyntheticBeta();
  const [path, setPath] = useState("");
  const importMutation = useImportLocalDicom();

  return (
    <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4 space-y-3">
      <div className="flex items-center gap-2 mb-1">
        <FolderInput size={14} className="text-[#60A5FA]" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-[#E8ECF4]">Import Local DICOM Files</h2>
        <span className="ml-auto text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
          Server-side scan
        </span>
      </div>
      <div className="flex items-end gap-3 flex-wrap">
        <div className="flex-1 min-w-[200px]">
          <label htmlFor="imaging-local-dicom-dir" className="block text-xs text-[var(--text-muted)] mb-1.5">
            Directory
          </label>
          <input
            id="imaging-local-dicom-dir"
            className="w-full rounded-lg bg-[#0A0A18] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] placeholder:text-[var(--text-ghost)] font-mono focus:outline-none focus:border-[#2DD4BF] transition-colors"
            value={path}
            onChange={(event) => setPath(event.target.value)}
            placeholder="/data/dicom-imports/run-001"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            if (syntheticBeta) return;
            importMutation.mutate({ path });
          }}
          disabled={syntheticBeta || !path || importMutation.isPending}
          title={
            syntheticBeta
              ? "Server-side DICOM import is disabled in this synthetic beta"
              : undefined
          }
          className="inline-flex items-center gap-2 rounded-lg border border-[#222256] bg-[#10102A] px-4 py-2 text-sm font-medium text-[#B4BAC8] hover:text-[#E8ECF4] hover:border-[#2A2A60] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {importMutation.isPending ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <FolderInput size={14} aria-hidden="true" />
          )}
          Queue Import
        </button>
      </div>
      {importMutation.isSuccess && (
        <div role="status" className="rounded-lg border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-4 py-3 text-xs text-[#2DD4BF]">
          Queued run #{importMutation.data.run_id}: {importMutation.data.status}
        </div>
      )}
      {importMutation.isError && (
        <div role="alert" className="rounded-lg border border-[#F0607A]/30 bg-[#F0607A]/10 px-4 py-3 text-xs text-[#F0607A]">
          {(importMutation.error as Error).message}
        </div>
      )}
    </div>
  );
}

export function ImagingStudiesTab() {
  const syntheticBeta = isSyntheticBeta();
  const [modality, setModality] = useState("");
  const [page, setPage] = useState(1);
  const [showImport, setShowImport] = useState(false);
  const dicomwebIndex = useIndexFromDicomweb();
  const { data, isLoading } = useImagingStudies({
    modality: modality || undefined,
    page,
    per_page: 25,
  });

  return (
    <div className="space-y-4">
      {/* Filter & ingestion controls */}
      <div className="flex items-end gap-3 flex-wrap">
        <div>
          <label htmlFor="imaging-modality-filter" className="block text-xs text-[var(--text-muted)] mb-1.5">
            Modality
          </label>
          <select
            id="imaging-modality-filter"
            className="w-44 rounded-lg bg-[#10102A] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] focus:outline-none focus:border-[#2DD4BF] focus:ring-1 focus:ring-[#2DD4BF]/40 transition-colors"
            value={modality}
            onChange={(e) => {
              setModality(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Modalities</option>
            <option value="CT">CT</option>
            <option value="MR">MR</option>
            <option value="PT">PT (PET)</option>
            <option value="US">US (Ultrasound)</option>
            <option value="CR">CR</option>
            <option value="DX">DX</option>
            <option value="MG">MG</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => {
            if (syntheticBeta) return;
            dicomwebIndex.mutate({ modality: modality || undefined, limit: 100 });
          }}
          disabled={syntheticBeta || dicomwebIndex.isPending}
          title={
            syntheticBeta
              ? "Orthanc DICOMweb indexing is not connected in this synthetic beta"
              : undefined
          }
          className="inline-flex items-center gap-2 rounded-lg border border-[#222256] bg-[#10102A] px-4 py-2 text-sm font-medium text-[#B4BAC8] hover:text-[#E8ECF4] hover:border-[#2A2A60] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {dicomwebIndex.isPending ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <FolderInput size={14} aria-hidden="true" />
          )}
          Queue DICOMweb Index
        </button>
        <button
          type="button"
          onClick={() => setShowImport((prev) => !prev)}
          aria-expanded={showImport}
          className="ml-auto inline-flex items-center gap-2 rounded-lg border border-[#222256] bg-[#10102A] px-3 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[#E8ECF4] hover:border-[#2A2A60] transition-colors"
        >
          <FolderInput size={14} aria-hidden="true" />
          {showImport ? "Hide Local Import" : "Server Local Import"}
        </button>
      </div>

      {syntheticBeta && (
        <div
          role="note"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200"
        >
          Orthanc DICOMweb indexing and server-side DICOM directory scans are disabled in this synthetic beta. Existing seeded studies and longitudinal timelines remain available.
        </div>
      )}

      {/* Collapsible server-side Local DICOM Import */}
      {showImport && <LocalImportPanel />}

      {dicomwebIndex.isSuccess && (
        <div role="status" className="rounded-lg border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-4 py-3 text-xs text-[#2DD4BF]">
          Queued run #{dicomwebIndex.data.run_id}: {dicomwebIndex.data.status}
        </div>
      )}
      {dicomwebIndex.isError && (
        <div role="alert" className="rounded-lg border border-[#F0607A]/30 bg-[#F0607A]/10 px-4 py-3 text-xs text-[#F0607A]">
          {(dicomwebIndex.error as Error).message}
        </div>
      )}

      <div className="rounded-lg border border-[#1C1C48] bg-[#10102A]">
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#1C1C48]">
                {["Study Date", "Modality", "Body Part", "Description", "Series", "Images", "Person", "Status", "Actions"].map(
                  (h) => (
                    <th
                      key={h}
                      scope="col"
                      className="relative px-4 py-2.5 text-left text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider"
                    >
                      {h === "Actions" ? <span className="sr-only">Actions</span> : h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#16163A]">
              {isLoading && (
                <tr>
                  <td colSpan={9} className="text-center py-10">
                    <Loader2 size={20} className="animate-spin text-[#2DD4BF] mx-auto" aria-label="Loading studies" />
                  </td>
                </tr>
              )}
              {!isLoading && !data?.data?.length && (
                <tr>
                  <td colSpan={9} className="text-center py-10 text-sm text-[var(--text-muted)]">
                    No studies indexed. Use &ldquo;Server Local Import&rdquo; above or click &ldquo;Queue DICOMweb Index&rdquo;.
                  </td>
                </tr>
              )}
              {data?.data?.map((study: ImagingStudy) => (
                <tr key={study.id} className="hover:bg-[#16163A] transition-colors">
                  <td className="px-4 py-3 text-[#B4BAC8] text-xs">{study.study_date ?? "--"}</td>
                  <td className="px-4 py-3">
                    <ModalityBadge modality={study.modality} />
                  </td>
                  <td className="px-4 py-3 text-[var(--text-muted)] text-xs">
                    {study.body_part ?? study.body_part_examined ?? "--"}
                  </td>
                  <td className="px-4 py-3 text-[var(--text-muted)] text-xs max-w-xs truncate">
                    {study.study_description ?? "--"}
                  </td>
                  <td className="px-4 py-3 text-[#B4BAC8] text-xs text-center">
                    {study.num_series}
                  </td>
                  <td className="px-4 py-3 text-[#B4BAC8] text-xs text-center">
                    {study.num_images}
                  </td>
                  <td className="px-4 py-3 text-[var(--text-muted)] text-xs">{study.person_id ?? "--"}</td>
                  <td className="px-4 py-3">
                    <StudyStatusBadge status={study.status} />
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      to={`/imaging/studies/${study.id}`}
                      className="inline-flex items-center gap-1 text-xs text-[#2DD4BF] hover:text-[#26B8A5] transition-colors"
                    >
                      Details <ChevronRight size={12} aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && (
          <div className="flex items-center justify-between px-4 py-2.5 text-xs text-[var(--text-muted)] border-t border-[#1C1C48]">
            <span>
              {data.total?.toLocaleString() ?? "0"} total studies · page {data.current_page} of{" "}
              {data.last_page}
            </span>
            {data.last_page > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="inline-flex items-center gap-1 rounded border border-[#222256] bg-[#10102A] px-2.5 py-1 text-xs text-[#B4BAC8] hover:border-[#2A2A60] hover:text-[#E8ECF4] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft size={14} aria-hidden="true" /> Prev
                </button>
                <button
                  type="button"
                  disabled={page >= data.last_page}
                  onClick={() => setPage((p) => Math.min(data.last_page, p + 1))}
                  aria-label="Next page"
                  className="inline-flex items-center gap-1 rounded border border-[#222256] bg-[#10102A] px-2.5 py-1 text-xs text-[#B4BAC8] hover:border-[#2A2A60] hover:text-[#E8ECF4] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Next <ChevronRight size={14} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
