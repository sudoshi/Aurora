import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";
import { useDeleteMessage } from "../../api";

interface DeleteConfirmationProps {
  messageId: number;
  onCancel: () => void;
  onDeleted: () => void;
}

export function DeleteConfirmation({ messageId, onCancel, onDeleted }: DeleteConfirmationProps) {
  const remove = useDeleteMessage();
  return (
    <Modal
      open
      onClose={onCancel}
      title="Delete message"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(messageId, { onSuccess: onDeleted })}>
            {remove.isPending ? "Deleting" : "Delete"}
          </Button>
        </>
      }
    >
      <p>The text is removed for everyone. Replies stay, under a note that the message was deleted.</p>
      {remove.isError && <p role="alert" className="form-error">{apiErrorMessage(remove.error, "The message could not be deleted. Try again.")}</p>}
    </Modal>
  );
}
