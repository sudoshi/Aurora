import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { useAuthStore } from "@/stores/authStore";
import { useAnnotateClinVar, useDeleteUpload, useGenomicUploads } from "../hooks/useGenomics";
import type { GenomicUpload } from "../types";
import { ActionNotice, type ActionResult } from "./ActionNotice";
import { GenomicUploadsTable } from "./GenomicUploadsTable";

export function UploadsTab({ onUpload }: { onUpload: () => void }) {
  const user = useAuthStore((s) => s.user);
  const isAdmin = useAuthStore((s) => s.isAdmin)();
  const [page, setPage] = useState(1);
  const [annotatingId, setAnnotatingId] = useState<number | null>(null);
  const [target, setTarget] = useState<GenomicUpload | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const uploads = useGenomicUploads({ page, per_page: 20 });
  const remove = useDeleteUpload();
  const annotate = useAnnotateClinVar();

  const runAnnotation = (upload: GenomicUpload) => {
    setResult(null);
    setAnnotatingId(upload.id);
    annotate.mutate(upload.id, {
      onSuccess: ({ result: r }) => setResult(r.annotated > 0
        ? { tone: "done", text: `${r.annotated.toLocaleString()} variants in ${upload.filename} now carry a ClinVar classification.` }
        : { tone: "warning", text: `No variant in ${upload.filename} needed a ClinVar classification.` }),
      onError: (error) => setResult({ tone: "critical", text: apiErrorMessage(error, "The upload was not annotated. Try again.") }),
      onSettled: () => setAnnotatingId(null),
    });
  };

  const confirmDelete = () => {
    if (!target) return;
    remove.mutate(target.id, {
      onSuccess: () => setResult({ tone: "done", text: `${target.filename} was deleted.` }),
      onError: (error) => setResult({ tone: "critical", text: apiErrorMessage(error, "The upload was not deleted. Try again.") }),
      onSettled: () => setTarget(null),
    });
  };

  return (
    <div className="stack">
      <ActionNotice result={result} />
      {uploads.isError
        ? <QueryErrorState message="Unable to load genomic uploads. Please try again." onRetry={() => void uploads.refetch()} isRetrying={uploads.isFetching} />
        : <GenomicUploadsTable uploadsPage={uploads.data} isLoading={uploads.isLoading} onPageChange={setPage} currentUserId={user?.id} isAdminUser={isAdmin}
            annotatingId={annotatingId} onAnnotate={runAnnotation} onRequestDelete={(u) => { setResult(null); setTarget(u); }} onUpload={onUpload} />}
      <Modal open={target !== null} onClose={() => setTarget(null)} title="Delete upload" size="sm" footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => setTarget(null)}>Cancel</button>
          <button type="button" className="btn btn-danger" disabled={remove.isPending} onClick={confirmDelete}>{remove.isPending ? "Deleting" : "Delete"}</button>
        </>
      }>
        <p>Permanently delete <strong>{target?.filename}</strong> and the variants staged from it? Variants already imported stay in the patient records. This cannot be undone.</p>
      </Modal>
    </div>
  );
}
