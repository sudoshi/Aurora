import { useState } from "react";
import { Paperclip } from "lucide-react";
import { apiErrorMessage } from "@/lib/api-error";
import { downloadDiscussionAttachment } from "../api/casesApi";
import type { CaseDiscussion } from "../types/case";

export function DiscussionFiles({ files }: { files: CaseDiscussion["attachments"] }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!files?.length) return null;
  const open = (file: { id: number; filename: string }) => {
    setFailed(null);
    downloadDiscussionAttachment(file).catch((error: unknown) => setFailed(apiErrorMessage(error, `${file.filename} could not be downloaded. Try again.`)));
  };
  return (
    <>
      {files.map((file) => (
        <p key={file.id} className="meta-line"><Paperclip size={13} aria-hidden="true" /><button type="button" className="link" aria-label={`Download ${file.filename}`} onClick={() => open(file)}>{file.filename}</button></p>
      ))}
      {failed && <p className="form-error" role="alert">{failed}</p>}
    </>
  );
}
