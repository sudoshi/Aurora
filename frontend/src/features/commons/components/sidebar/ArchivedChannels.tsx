import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/dates";
import { useArchivedChannels, useRestoreChannel } from "../../api";

export function ArchivedChannels({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { data: channels = [], isLoading, isError, refetch } = useArchivedChannels();
  const restore = useRestoreChannel();
  return (
    <Modal open onClose={onClose} title="Archived channels" size="sm">
      {isLoading && <div className="skeleton skeleton-card" />}
      {isError && <QueryErrorState compact message="The archived channels did not load." onRetry={() => void refetch()} />}
      {!isLoading && !isError && channels.length === 0 && <p className="section-note">No channel is archived.</p>}
      <ul className="rows">
        {channels.map((channel) => (
          <li key={channel.id} className="row">
            <span className="row-main">
              <span className="row-title"># {channel.slug}</span>
              <span className="row-meta">Archived {formatDate(channel.archived_at)}{channel.can_restore ? "" : ". Its owner can restore it"}</span>
            </span>
            {channel.can_restore && <Button size="sm" aria-label={`Restore #${channel.slug}`} disabled={restore.isPending} onClick={() => restore.mutate(channel.slug, { onSuccess: () => { navigate(`/commons/${channel.slug}`); onClose(); } })}>Restore</Button>}
          </li>
        ))}
      </ul>
      {restore.isError && <p role="alert" className="form-error">{apiErrorMessage(restore.error, "The channel was not restored. Try again.")}</p>}
    </Modal>
  );
}
