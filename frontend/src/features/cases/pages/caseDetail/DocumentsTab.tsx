import { useCallback, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate, humanize } from "@/lib/dates";
import { useAuthStore } from "@/stores/authStore";
import { useCaseDocuments, useDeleteDocument, useDownloadDocument, useUploadDocument } from "../../hooks/useCases";
import type { CaseDocument } from "../../types/case";

const TYPES = ["pathology_report", "radiology", "genomic", "clinical_note", "external", "other"];
const MAX_BYTES = 50 * 1024 * 1024;

function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function UploadDialog({ caseId, onClose }: { caseId: number; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [type, setType] = useState("pathology_report");
  const [description, setDescription] = useState("");
  const upload = useUploadDocument();
  const tooLarge = (file?.size ?? 0) > MAX_BYTES;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (file) upload.mutate({ caseId, file, documentType: type, description: description.trim() || undefined }, { onSuccess: onClose });
  };
  return (
    <Modal open onClose={onClose} title="Upload document" footer={(
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="upload-document" className="btn btn-primary" disabled={!file || tooLarge || upload.isPending}>{upload.isPending ? "Uploading" : "Upload"}</button>
      </>
    )}>
      <form id="upload-document" onSubmit={submit}>
        <div className="form-group">
          <label className="form-label" htmlFor="document-file">File</label>
          <input id="document-file" type="file" className="form-input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <p className={tooLarge ? "form-error" : "form-helper"}>{tooLarge ? "This file is larger than 50 MB." : "Up to 50 MB. Synthetic material only."}</p>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="document-type">Type</label>
          <select id="document-type" className="form-input form-select" value={type} onChange={(e) => setType(e.target.value)}>
            {TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="document-description">Description (optional)</label>
          <input id="document-description" className="form-input" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {upload.isError && <p className="form-error" role="alert">{apiErrorMessage(upload.error, "Unable to upload the file. Please try again.")}</p>}
      </form>
    </Modal>
  );
}

function DeleteDialog({ document, onClose }: { document: CaseDocument; onClose: () => void }) {
  const remove = useDeleteDocument();
  return (
    <Modal open onClose={onClose} title="Delete document" size="sm" footer={(
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Keep it</button>
        <button type="button" className="btn btn-danger" disabled={remove.isPending} onClick={() => remove.mutate(document.id, { onSuccess: onClose })}>Delete document</button>
      </>
    )}>
      <p>{document.filename} will no longer be available to the team.</p>
      {remove.isError && <p className="form-error" role="alert">{apiErrorMessage(remove.error, "Unable to delete the document. Please try again.")}</p>}
    </Modal>
  );
}

export function DocumentsTab({ caseId, createdBy }: { caseId: number; createdBy: number }) {
  const documents = useCaseDocuments(caseId);
  const download = useDownloadDocument();
  const userId = useAuthStore((s) => s.user?.id);
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<CaseDocument | null>(null);
  const closeUpload = useCallback(() => setUploading(false), []);
  const closeDelete = useCallback(() => setDeleting(null), []);
  const mayDelete = (d: CaseDocument) => isAdmin || userId === createdBy || userId === (d.uploaded_by ?? d.uploader?.id);

  return (
    <section aria-labelledby="documents-title">
      <div className="section-head">
        <h2 className="section-title" id="documents-title">Documents</h2>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setUploading(true)}>Upload document</button>
      </div>
      {documents.isLoading && <div className="skeleton" style={{ height: 90 }} />}
      {documents.isError && <QueryErrorState message="Unable to load documents. Please try again." onRetry={() => documents.refetch()} isRetrying={documents.isFetching} />}
      {download.isError && <p className="form-error" role="alert">Unable to download the file. It may no longer be stored.</p>}
      {documents.data?.length === 0 && <p className="section-note">No document is attached. Reports, letters and images added here are visible to the case team.</p>}
      {(documents.data?.length ?? 0) > 0 && (
        <div className="panel panel-flush table-wrap" tabIndex={0} role="region" aria-label="Case documents">
          <table className="data-table">
            <thead><tr><th scope="col">File</th><th scope="col">Type</th><th scope="col">Added</th><th scope="col" className="right">Size</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {documents.data?.map((d) => (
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
      {uploading && <UploadDialog caseId={caseId} onClose={closeUpload} />}
      {deleting && <DeleteDialog document={deleting} onClose={closeDelete} />}
    </section>
  );
}
