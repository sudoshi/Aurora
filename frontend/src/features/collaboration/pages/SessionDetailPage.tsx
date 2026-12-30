import { useCallback, useState } from "react";
import { isAxiosError } from "axios";
import { Link, useParams } from "react-router-dom";
import { useSetPageTitle } from "@/components/layout/pageTitle";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDateTime } from "@/lib/dates";
import { useAuthStore } from "@/stores/authStore";
import { SessionActions } from "../components/SessionActions";
import { SessionAgenda } from "../components/SessionAgenda";
import { SessionDecisionLog } from "../components/SessionDecisionLog";
import { SessionForm } from "../components/SessionForm";
import { SessionNotes } from "../components/SessionNotes";
import { SessionParticipants } from "../components/SessionParticipants";
import { useSession, useUpdateSession } from "../hooks/useSessions";
import { sessionTypeLabel } from "../options";

export default function SessionDetailPage() {
  const { id } = useParams();
  const sessionId = Number(id) || 0;
  const query = useSession(sessionId);
  const update = useUpdateSession();
  const userId = useAuthStore((s) => s.user?.id);
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const [editing, setEditing] = useState(false);
  const { reset } = update;
  const closeEdit = useCallback(() => { setEditing(false); reset(); }, [reset]);
  const session = query.data;
  useSetPageTitle(session?.title);

  if (query.isLoading) return <div role="status" className="stack" aria-label="Loading session"><div className="skeleton skeleton-heading" /><div className="skeleton" style={{ height: 300 }} /></div>;
  if (!session) {
    const missing = sessionId === 0 || (isAxiosError(query.error) && query.error.response?.status === 404);
    return missing ? (
      <div className="empty-state">
        <h1 className="empty-title">Session not found</h1>
        <p className="empty-message">It may have been deleted.</p>
        <Link className="btn btn-secondary btn-sm" to="/sessions">All sessions</Link>
      </div>
    ) : <QueryErrorState message="Unable to load this session. Please try again." onRetry={() => query.refetch()} isRetrying={query.isFetching} />;
  }
  const canManage = isAdmin || session.created_by === userId;

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">{session.title}</h1>
          <div className="meta-line" style={{ marginTop: 7 }}>
            <StateBadge value={session.status} />
            <span>{formatDateTime(session.scheduled_at)}, {session.duration_minutes} min</span>
            <span>{sessionTypeLabel(session.session_type)}</span>
            {session.creator && <span>Organized by {session.creator.name}</span>}
          </div>
          {session.description && <p className="page-subtitle" style={{ marginTop: 9 }}>{session.description}</p>}
          {session.started_at && <p className="section-note" style={{ marginTop: 5 }}>Started {formatDateTime(session.started_at)}{session.ended_at ? `, ended ${formatDateTime(session.ended_at)}` : ""}</p>}
        </div>
        <SessionActions session={session} canManage={canManage} onEdit={() => setEditing(true)} />
      </header>
      <div className="split">
        <div className="stack">
          <SessionAgenda session={session} canManage={canManage} />
          <SessionDecisionLog session={session} />
        </div>
        <div className="stack">
          <SessionParticipants session={session} canManage={canManage} />
          <SessionNotes session={session} canManage={canManage} />
        </div>
      </div>
      {editing && (
        <SessionForm session={session} isPending={update.isPending} onClose={closeEdit}
          error={update.isError ? apiErrorMessage(update.error, "Unable to save the session. Please try again.") : null}
          onSubmit={(data) => update.mutate({ id: session.id, data }, { onSuccess: closeEdit })} />
      )}
    </div>
  );
}
