import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";

interface ConfirmDeleteProps {
  title: string;
  text: string;
  isPending: boolean;
  error: unknown;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDelete({ title, text, isPending, error, onConfirm, onClose }: ConfirmDeleteProps) {
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={isPending} onClick={onConfirm}>{isPending ? "Deleting" : "Delete"}</Button>
        </>
      }
    >
      <p>{text}</p>
      {error != null && <p role="alert" className="form-error">{apiErrorMessage(error, "It could not be deleted. Try again.")}</p>}
    </Modal>
  );
}
