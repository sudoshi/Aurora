import { useEffect, useState } from "react";
import { Download, FileText, Image as ImageIcon, Loader2 } from "lucide-react";
import apiClient from "@/lib/api-client";
import type { Attachment } from "../../types";

interface AttachmentDisplayProps {
  attachments: Attachment[];
}

function isImage(mime: string): boolean {
  return mime.startsWith("image/");
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function fetchAttachmentBlob(id: number): Promise<Blob> {
  const { data } = await apiClient.get<Blob>(`/commons/attachments/${id}/download`, {
    responseType: "blob",
  });
  return data;
}

function AuthenticatedImageThumbnail({ attachment }: { attachment: Attachment }) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    fetchAttachmentBlob(attachment.id)
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
        setFailed(false);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [attachment.id]);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const blob = await fetchAttachmentBlob(attachment.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = attachment.original_name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleDownload()}
      disabled={downloading}
      aria-label={`Download ${attachment.original_name}`}
      className="group relative block max-w-[240px] overflow-hidden rounded-md border border-border bg-muted/40 text-left"
    >
      {objectUrl ? (
        <img
          src={objectUrl}
          alt={attachment.original_name}
          className="h-auto max-h-40 w-full object-cover"
          loading="lazy"
        />
      ) : failed ? (
        <div className="flex h-24 w-44 flex-col items-center justify-center gap-1 px-3 text-xs text-muted-foreground">
          <ImageIcon className="h-5 w-5" />
          <span className="max-w-full truncate">{attachment.original_name}</span>
        </div>
      ) : (
        <div className="flex h-24 w-44 items-center justify-center">
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        </div>
      )}
      <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
        {downloading ? (
          <Loader2 className="h-5 w-5 animate-spin text-white" />
        ) : (
          <Download className="h-5 w-5 text-white" />
        )}
      </div>
    </button>
  );
}

export function AttachmentDisplay({ attachments }: AttachmentDisplayProps) {
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  if (attachments.length === 0) return null;

  const images = attachments.filter((a) => isImage(a.mime_type));
  const files = attachments.filter((a) => !isImage(a.mime_type));

  const handleFileDownload = async (file: Attachment) => {
    setDownloadingId(file.id);
    try {
      const blob = await fetchAttachmentBlob(file.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.original_name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setDownloadingId((cur) => (cur === file.id ? null : cur));
    }
  };

  return (
    <div className="mt-2 space-y-2">
      {/* Image thumbnails */}
      {images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map((img) => (
            <AuthenticatedImageThumbnail key={img.id} attachment={img} />
          ))}
        </div>
      )}

      {/* Non-image files */}
      {files.map((file) => (
        <button
          key={file.id}
          type="button"
          onClick={() => void handleFileDownload(file)}
          disabled={downloadingId === file.id}
          className="flex w-full max-w-xs items-center gap-2 rounded-md border border-border bg-muted/50 px-3 py-2 text-left text-sm text-foreground hover:bg-muted transition-colors disabled:opacity-60"
        >
          {downloadingId === file.id ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
          ) : file.mime_type === "application/pdf" ? (
            <FileText className="h-4 w-4 shrink-0 text-red-400" />
          ) : (
            <ImageIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          )}
          <span className="min-w-0 flex-1 truncate">{file.original_name}</span>
          <span className="shrink-0 text-xs text-muted-foreground">
            {formatSize(file.size_bytes)}
          </span>
        </button>
      ))}
    </div>
  );
}
