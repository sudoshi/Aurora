import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { apiErrorMessage } from "@/lib/api-error";
import { useAuthStore } from "@/stores/authStore";

interface DeleteEntryProps {
  kind: "flag" | "task";
  title: string;
  ownerId: number;
  remove: { mutate: (options: { onSuccess: () => void }) => void; isPending: boolean; error: unknown };
}

/** Removes a flag or task entered by mistake. Shown to the person who added it and to administrators. */
export function DeleteEntry({ kind, title, ownerId, remove }: DeleteEntryProps) {
  const [asking, setAsking] = useState(false);
  const mine = useAuthStore((state) => state.user?.id) === ownerId;
  const isAdmin = useAuthStore((state) => state.isAdmin());
  if (!mine && !isAdmin) return null;
  const close = () => setAsking(false);
  return (
    <>
      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete ${title}`} title={`Delete ${kind}`} onClick={() => setAsking(true)}><Trash2 size={14} aria-hidden="true" /></button>
      {asking && (
        <Modal open onClose={close} title={`Delete this ${kind}?`} size="sm" footer={(
          <>
            <button type="button" className="btn btn-ghost" onClick={close}>Cancel</button>
            <button type="button" className="btn btn-danger" disabled={remove.isPending} onClick={() => remove.mutate({ onSuccess: close })}>Delete</button>
          </>
        )}>
          <p>{title} is removed from the record. {kind === "flag" ? "To keep it as handled, resolve it instead." : "To keep it as done, complete it instead."}</p>
          {Boolean(remove.error) && <p className="form-error" role="alert">{apiErrorMessage(remove.error, `The ${kind} was not deleted. Try again.`)}</p>}
        </Modal>
      )}
    </>
  );
}
