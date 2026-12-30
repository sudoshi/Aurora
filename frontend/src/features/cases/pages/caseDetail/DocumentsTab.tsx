import { useCallback, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate, humanize } from "@/lib/dates";
import { useAuthStore } from "@/stores/authStore";
import { CaseDestination, type CaseContext } from "../../components/CaseDestination";
import { useCaseDocuments, useDeleteDocument, useDownloadDocument, useUploadDocument } from "../../hooks/useCases";
import type { CaseDocument } from "../../types/case";

const TYPES = ["pathology_report", "radiology", "genomic", "clinical_note", "external", "other"];
const MAX_BYTES = 50 * 1024 * 1024;

function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function UploadDialog({ record, onClose }: { record: CaseContext; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [type, setType] = useState("pathology_report");
  const [description, setDescription] = useState("");
  const upload = useUploadDocument();
  const tooLarge = (file?.size ?? 0) > MAX_BYTES;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!file || tooLarge || upload.isPending) return;
    upload.mutate({ caseId: record.id, file, documentType: type, description: description.trim() || undefined }, { onSuccess: onClose });
  };
  return (
    <Modal open onClose={onClose} title="Upload document" footer={(
      <>
        <CaseDestination record={record} id="upload-destination" />
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="upload-document" className="btn btn-primary" aria-describedby="upload-destination upload-file-summary" disabled={!file || tooLarge || upload.isPending}>{upload.isPending ? "Uploading" : "Upload"}</button>
      </>
    )}>
      <form id="upload-document" onSubmit={submit}>
        <div className="form-group">
          <label className="form-label" htmlFor="document-file">File</label>
          <input id="document-file" type="file" className="form-input" aria-describedby="upload-file-summary" aria-invalid={tooLarge} disabled={upload.isPending}
            onChange={(e) => { upload.reset(); setFile(e.target.files?.[0] ?? null); }} />
          <p id="upload-file-summary" role="status" className={tooLarge ? "form-error" : "form-helper"}>
            {file && <span className="row-title">{file.name} · {fileSize(file.size)}</span>}
            {tooLarge ? "This file is larger than 50 MB." : "Up to 50 MB. Synthetic material only."}
          </p>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="document-type">Type</label>
          <select id="document-type" className="form-input form-select" value={type} disabled={upload.isPending} onChange={(e) => setType(e.target.value)}>
            {TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="document-description">Description (optional)</label>
          <input id="document-description" className="form-input" value={description} disabled={upload.isPending} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {upload.isError && <p className="form-error" role="alert">{apiErrorMessage(upload.error, "Unable to upload the file. Please try again.")}</p>}
      </form>
    </Modal>
  );
}

function DeleteDialog({ document, record, available, onClose }: { document: CaseDocument; record: CaseContext; available: boolean; onClose: () => void }) {
  const remove = useDeleteDocument();
  return (
    <Modal open onClose={onClose} title="Delete document" footer={(
      <>
        <CaseDestination record={record} id="delete-destination" />
        <button type="button" className="btn btn-ghost" onClick={onClose}>Keep it</button>
        <button type="button" className="btn btn-danger" aria-describedby="delete-destination delete-file-summary" disabled={!available || remove.isPending} onClick={() => remove.mutate(document.id, { onSuccess: onClose })}>Delete document</button>
      </>
    )}>
      {available
        ? <p id="delete-file-summary" className="row-title"><strong>{document.filename}</strong> will no longer be available to the team.</p>
        : <p id="delete-file-summary" className="form-error" role="alert">This document is no longer available for deletion. Close and review the case documents.</p>}
      {remove.isError && <p className="form-error" role="alert">{apiErrorMessage(remove.error, "Unable to delete the document. Please try again.")}</p>}
    </Modal>
  );
}

export function DocumentsTab({ record }: { record: CaseContext }) {
  const { id: caseId, created_by: createdBy } = record;
  const documents = useCaseDocuments(caseId);
  const download = useDownloadDocument();
  const userId = useAuthStore((s) => s.user?.id);
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<CaseDocument | null>(null);
  const closeUpload = useCallback(() => setUploading(false), []);
  const closeDelete = useCallback(() => setDeleting(null), []);
  const mayDelete = (d: CaseDocument) => isAdmin || (userId !== undefined && (userId === createdBy || userId === (d.uploaded_by ?? d.uploader?.id)));
  const mismatched = documents.data?.some((d) => d.case_id !== caseId);
  const rows = documents.isError || mismatched ? undefined : documents.data;
  const current = deleting && rows?.find((d) => d.id === deleting.id && d.filename === deleting.filename);

  return (
    <section aria-labelledby="documents-title">
      <div className="section-head">
        <h2 className="section-title" id="documents-title">Documents</h2>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setUploading(true)}>Upload document</button>
      </div>
      {documents.isLoading && <div className="skeleton" style={{ height: 90 }} />}
      {(documents.isError || mismatched) && <QueryErrorState message={mismatched ? "These documents do not match this case. Reload before reviewing." : "Unable to load documents. Please try again."} onRetry={() => documents.refetch()} isRetrying={documents.isFetching} />}
      {download.isError && <p className="form-error" role="alert">Unable to download the file. It may no longer be stored.</p>}
      {rows?.length === 0 && <p className="section-note">No document is attached. Reports, letters and images added here are visible to the case team.</p>}
      {(rows?.length ?? 0) > 0 && (
        <div className="panel panel-flush table-wrap" tabIndex={0} role="region" aria-label="Case documents">
          <table className="data-table">
            <thead><tr><th scope="col">File</th><th scope="col">Type</th><th scope="col">Added</th><th scope="col" className="right">Size</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {rows?.map((d) => (
                <tr key={d.id}>
                  <td><span className="row-title">{d.filename}</span>{d.description && <span className="row-meta">{d.description}</span>}</td>
                  <td>{humanize(d.document_type)}</td>
                  <td>{formatDate(d.created_at)}{d.uploader && <span className="row-meta">{d.uploader.name}</span>}</td>
                  <td className="num right">{fileSize(d.size)}</td>
                  <td className="right" style={{ whiteSpace: "nowrap" }}>
                    <button type="button" className="btn btn-ghost btn-sm" aria-label={`Download ${d.filename}`} disabled={download.isPending} onClick={() => download.mutate(d)}>Download</button>
                    {mayDelete(d) && <button type="button" className="btn btn-ghost btn-sm" aria-label={`Delete ${d.filename}`} onClick={() => setDeleting(d)}>Delete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {uploading && <UploadDialog record={record} onClose={closeUpload} />}
      {deleting && <DeleteDialog document={deleting} available={!!current && mayDelete(current)} record={record} onClose={closeDelete} />}
    </section>
  );
}
