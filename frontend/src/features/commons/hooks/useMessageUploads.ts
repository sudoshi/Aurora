import { useState } from "react";
import { isAxiosError } from "axios";
import { useUploadAttachment } from "../api";

export interface FailedUpload {
  key: string;
  slug: string;
  messageId: number;
  file: File;
  error: string;
  retrying: boolean;
}

/** Statuses whose server message tells the user what to change. */
const EXPLAINED = new Set([403, 413, 422]);

function uploadError(error: unknown, fileName: string): string {
  if (isAxiosError<{ message?: string }>(error)) {
    const message = error.response?.data?.message?.trim();
    if (message && EXPLAINED.has(error.response?.status ?? 0)) return `${fileName}: ${message}`;
  }
  return `Upload failed for ${fileName}. Your message was posted without this file.`;
}

/** Uploads files after their message is posted, and keeps the failures for a retry. */
export function useMessageUploads(slug: string) {
  const upload = useUploadAttachment();
  const [failed, setFailed] = useState<FailedUpload[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const patch = (key: string, change: Partial<FailedUpload>) => setFailed((items) => items.map((item) => (item.key === key ? { ...item, ...change } : item)));
  const dismiss = (key: string) => setFailed((items) => items.filter((item) => item.key !== key));

  function start(target: string, messageId: number, files: File[]) {
    setStatus(null);
    for (const file of files) {
      upload.mutateAsync({ slug: target, messageId, file }).catch((error: unknown) => {
        setFailed((items) => [...items, { key: crypto.randomUUID(), slug: target, messageId, file, error: uploadError(error, file.name), retrying: false }]);
      });
    }
  }

  function retry(item: FailedUpload) {
    if (item.retrying) return;
    setStatus(null);
    patch(item.key, { retrying: true });
    upload.mutateAsync({ slug: item.slug, messageId: item.messageId, file: item.file })
      .then(() => {
        dismiss(item.key);
        setStatus(`Uploaded ${item.file.name}.`);
      })
      .catch((error: unknown) => patch(item.key, { retrying: false, error: uploadError(error, item.file.name) }));
  }

  return { failed: failed.filter((item) => item.slug === slug), status, start, retry, dismiss, clearStatus: () => setStatus(null) };
}
