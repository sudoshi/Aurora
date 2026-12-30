import { useEffect, useState } from "react";
import { Download, FileText, Trash2 } from "lucide-react";
import apiClient from "@/lib/api-client";
import { useAuthStore } from "@/stores/authStore";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";
import type { Attachment } from "../../types";
import { useDeleteAttachment } from "../../api";
import { formatFileSize } from "../../utils/text";

async function fetchAttachmentBlob(id: number): Promise<Blob> {
  const { data } = await apiClient.get<Blob>(`/commons/attachments/${id}/download`, { responseType: "blob" });
  return data;
}

/** The download route needs the bearer token, so an image loads as a blob. */
function useImagePreview(attachment: Attachment, enabled: boolean): string | null {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let created: string | null = null;
    fetchAttachmentBlob(attachment.id)
      .then((blob) => {
        if (!active) return;
        created = URL.createObjectURL(blob);
        setObjectUrl(created);
      })
      .catch(() => undefined); // The file name stays, and the download reports its own error.
    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [attachment.id, enabled]);
  return objectUrl;
}

function AttachmentItem({ attachment }: { attachment: Attachment }) {
  const userId = useAuthStore((state) => state.user?.id);
  const remove = useDeleteAttachment();
  const isImage = attachment.mime_type.startsWith("image/");
  const preview = useImagePreview(attachment, isImage);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function download() {
    setBusy(true);
    setFailed(false);
    try {
      const url = URL.createObjectURL(await fetchAttachmentBlob(attachment.id));
      const link = document.createElement("a");
      link.href = url;
      link.download = attachment.original_name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className={isImage ? "attachment is-image" : "attachment"}>
        {preview && (
          <button type="button" className="attachment-open" style={{ padding: 6 }} disabled={busy} onClick={() => void download()} aria-label={`Open image ${attachment.original_name}`}>
            <img src={preview} alt={attachment.original_name} loading="lazy" />
          </button>
        )}
        <div className="flex">
          <button type="button" className="attachment-open" disabled={busy} onClick={() => void download()} title={`Download ${attachment.original_name}`}>
            {isImage ? <Download size={15} aria-hidden="true" /> : <FileText size={15} aria-hidden="true" />}
            <span className="label">{attachment.original_name}</span>
            <span className="section-note num">{busy ? "Downloading" : formatFileSize(attachment.size_bytes)}</span>
          </button>
          {userId !== undefined && attachment.user_id === userId && (
            <button type="button" className="btn btn-ghost btn-icon" aria-label="Delete this file" title="Delete this file" onClick={() => setConfirming(true)}>
              <Trash2 size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {failed && <p role="alert" className="form-error">The file could not be downloaded. Try again.</p>}
      {confirming && (
        <Modal
          open
          onClose={() => setConfirming(false)}
          title="Delete file"
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
              <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(attachment.id, { onSuccess: () => setConfirming(false) })}>
                {remove.isPending ? "Deleting" : "Delete file"}
              </Button>
            </>
          }
        >
          <p>{attachment.original_name} is removed from the message for everyone. This cannot be undone.</p>
          {remove.isError && <p role="alert" className="form-error">{apiErrorMessage(remove.error, "The file could not be deleted. Try again.")}</p>}
        </Modal>
      )}
    </div>
  );
}

export function AttachmentDisplay({ attachments }: { attachments: Attachment[] }) {
  if (attachments.length === 0) return null;
  return <div className="msg-extras" style={{ alignItems: "flex-start" }}>{attachments.map((file) => <AttachmentItem key={file.id} attachment={file} />)}</div>;
}
