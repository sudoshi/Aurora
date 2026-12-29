import { useState } from "react";
import { FileText, Download, Trash2, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useCaseDocuments,
  useUploadDocument,
  useDeleteDocument,
} from "../../hooks/useCases";
import { DOC_TYPES, formatDocumentSize } from "../caseDetail.utils";

export function DocumentsTab({ caseId }: { caseId: number }) {
  const { data: documents, isLoading } = useCaseDocuments(caseId);
  const uploadDoc = useUploadDocument();
  const deleteDoc = useDeleteDocument();
  const [docType, setDocType] = useState("clinical_report");
  const [description, setDescription] = useState("");

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    uploadDoc.mutate(
      {
        caseId,
        file,
        documentType: docType,
        description: description.trim() || undefined,
      },
      {
        onSuccess: () => {
          setDescription("");
          e.target.value = "";
        },
      },
    );
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <span className="text-sm text-[var(--text-muted)]">Loading documents...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Document list */}
      {(documents ?? []).length > 0 ? (
        <div className="space-y-2">
          {(documents ?? []).map((doc) => (
            <div
              key={doc.id}
              className="flex items-center justify-between rounded-lg border border-[#1C1C48] bg-[#16163A] p-3"
            >
              <div className="flex items-center gap-3">
                <FileText size={16} className="text-[var(--text-muted)]" />
                <div>
                  <p className="text-sm font-medium text-[#B4BAC8]">
                    {doc.filename}
                  </p>
                  <div className="flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
                    <span className="rounded bg-[#1C1C48] px-1.5 py-0.5 font-['IBM_Plex_Mono',monospace]">
                      {doc.document_type.replace(/_/g, " ")}
                    </span>
                    <span>&middot;</span>
                    <span className="font-['IBM_Plex_Mono',monospace]">
                      {formatDocumentSize(doc.size)}
                    </span>
                    {doc.uploader && (
                      <>
                        <span>&middot;</span>
                        <span>{doc.uploader.name}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <a
                  href={doc.filepath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[#1C1C48] hover:text-[#7A8298]"
                  title="Download"
                >
                  <Download size={14} />
                </a>
                <button
                  type="button"
                  onClick={() => deleteDoc.mutate(doc.id)}
                  disabled={deleteDoc.isPending}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[#00D68F15] hover:text-[#F0607A]"
                  title="Delete"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#2A2A60] bg-[#10102A] py-12">
          <FileText size={24} className="mb-2 text-[var(--text-muted)]" />
          <p className="text-sm text-[#7A8298]">No documents uploaded</p>
        </div>
      )}

      {/* Upload form */}
      <div className="rounded-lg border border-[#1C1C48] bg-[#16163A] p-4">
        <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#7A8298]">
          Upload Document
        </h4>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <div className="form-group">
            <label htmlFor="doc-type" className="form-label">
              Document Type
            </label>
            <select
              id="doc-type"
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="form-input"
            >
              {DOC_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="doc-desc" className="form-label">
              Description (optional)
            </label>
            <input
              id="doc-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief description..."
              className="form-input"
            />
          </div>
        </div>
        <label
          htmlFor="doc-file"
          className={cn(
            "flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[#2A2A60] py-6 transition-colors",
            "hover:border-[#2DD4BF]/30 hover:bg-[#10102A]",
            uploadDoc.isPending && "pointer-events-none opacity-50",
          )}
        >
          <Upload size={16} className="text-[var(--text-muted)]" />
          <span className="text-sm text-[#7A8298]">
            {uploadDoc.isPending ? "Uploading..." : "Click to select a file"}
          </span>
          <input
            id="doc-file"
            type="file"
            onChange={handleFileUpload}
            className="hidden"
            disabled={uploadDoc.isPending}
          />
        </label>
      </div>
    </div>
  );
}
