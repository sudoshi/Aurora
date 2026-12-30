import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";
import { useCreateReviewRequest, useMembers } from "../../api";

interface RequestReviewModalProps {
  slug: string;
  messageId: number;
  currentUserId: number;
  onClose: () => void;
}

export function RequestReviewModal({ slug, messageId, currentUserId, onClose }: RequestReviewModalProps) {
  const { data: members = [] } = useMembers(slug);
  const create = useCreateReviewRequest();
  const [reviewer, setReviewer] = useState("");

  return (
    <Modal
      open
      onClose={onClose}
      title="Request review"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={create.isPending} onClick={() => create.mutate({ slug, messageId, reviewerId: reviewer ? Number(reviewer) : undefined }, { onSuccess: onClose })}>
            {create.isPending ? "Sending" : "Request review"}
          </Button>
        </>
      }
    >
      <div className="form-group">
        <label className="form-label" htmlFor="review-person">Reviewer</label>
        <select id="review-person" className="form-input form-select" value={reviewer} onChange={(event) => setReviewer(event.target.value)}>
          <option value="">Anyone in the channel</option>
          {members.filter((member) => member.user_id !== currentUserId).map((member) => <option key={member.id} value={member.user_id}>{member.user.name}</option>)}
        </select>
        <p className="form-helper">The request appears under Reviews in the channel details until someone approves it or asks for changes.</p>
      </div>
      {create.isError && <p role="alert" className="form-error">{apiErrorMessage(create.error, "The request was not sent. Try again.")}</p>}
    </Modal>
  );
}
