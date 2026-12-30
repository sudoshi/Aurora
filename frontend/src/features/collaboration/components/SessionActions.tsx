import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { apiErrorMessage } from "@/lib/api-error";
import { useAuthStore } from "@/stores/authStore";
import { useAttendance, useCancelSession, useDeleteSession, useEndSession, useStartSession } from "../hooks/useSessions";
import type { Session } from "../types/session";

const CONFIRM = {
  end: { title: "End session", text: "Ending locks the agenda. Decisions can still be voted on from their cases.", keep: "Keep it running", danger: false },
  cancel: { title: "Cancel session", text: "The session stays in the list as cancelled and its agenda is locked.", keep: "Keep it", danger: true },
  remove: { title: "Delete session", text: "The session, its agenda and its participant list will no longer be available. Decisions stay with their cases.", keep: "Keep it", danger: true },
} as const;
type Confirm = keyof typeof CONFIRM;

export function SessionActions({ session, canManage, onEdit }: { session: Session; canManage: boolean; onEdit: () => void }) {
  const navigate = useNavigate();
  const userId = useAuthStore((s) => s.user?.id);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const start = useStartSession();
  const end = useEndSession();
  const cancel = useCancelSession();
  const remove = useDeleteSession();
  const attendance = useAttendance(session.id);
  const close = useCallback(() => setConfirm(null), []);
  const isOpen = session.status === "scheduled" || session.status === "live";
  const me = session.participants?.find((p) => p.user_id === userId && !p.left_at);
  const joined = Boolean(me?.joined_at);
  const error = start.error ?? attendance.error;
  const confirmError = end.error ?? cancel.error ?? remove.error;

  const run = () => {
    if (confirm === "end") end.mutate(session.id, { onSuccess: close });
    if (confirm === "cancel") cancel.mutate(session.id, { onSuccess: close });
    if (confirm === "remove") remove.mutate(session.id, { onSuccess: () => navigate("/sessions") });
  };

  return (
    <div>
      <div className="page-actions">
        {isOpen && <button type="button" className="btn btn-secondary" disabled={attendance.isPending} onClick={() => attendance.mutate(joined ? "leave" : "join")}>{joined ? "Leave" : "Join"}</button>}
        {canManage && isOpen && <button type="button" className="btn btn-secondary" onClick={onEdit}>Edit session</button>}
        {canManage && session.status === "scheduled" && <button type="button" className="btn btn-ghost" onClick={() => setConfirm("cancel")}>Cancel session</button>}
        {canManage && session.status !== "live" && <button type="button" className="btn btn-danger" onClick={() => setConfirm("remove")}>Delete</button>}
        {canManage && session.status === "scheduled" && <button type="button" className="btn btn-primary" disabled={start.isPending} onClick={() => start.mutate(session.id)}>Start session</button>}
        {canManage && session.status === "live" && <button type="button" className="btn btn-primary" onClick={() => setConfirm("end")}>End session</button>}
      </div>
      {error && <p className="form-error" role="alert">{apiErrorMessage(error, "Unable to update the session. Please try again.")}</p>}
      {confirm && (
        <Modal open onClose={close} title={CONFIRM[confirm].title} size="sm" footer={(
          <>
            <button type="button" className="btn btn-ghost" onClick={close}>{CONFIRM[confirm].keep}</button>
            <button type="button" className={CONFIRM[confirm].danger ? "btn btn-danger" : "btn btn-primary"} disabled={end.isPending || cancel.isPending || remove.isPending} onClick={run}>{CONFIRM[confirm].title}</button>
          </>
        )}>
          <p className="section-head"><strong>{session.title}</strong></p>
          <p>{CONFIRM[confirm].text}</p>
          {confirmError && <p className="form-error" role="alert">{apiErrorMessage(confirmError, "Unable to update the session. Please try again.")}</p>}
        </Modal>
      )}
    </div>
  );
}
