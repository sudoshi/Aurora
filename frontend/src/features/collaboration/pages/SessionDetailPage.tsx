import { useState, useEffect } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
  ArrowLeft, Loader2, Play, Square, Radio, Clock,
  Calendar, Users, Briefcase, Pencil, Plus, Trash2,
} from "lucide-react";

import { useAuthStore } from "@/stores/authStore";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useCases } from "@/features/cases/hooks/useCases";
import {
  useSession,
  useStartSession,
  useEndSession,
  useUpdateSession,
  useAddSessionCase,
  useRemoveSessionCase,
} from "../hooks/useSessions";
import { SessionForm } from "../components/SessionForm";
import type { SessionCase, SessionParticipant, UpdateSessionData } from "../types/session";

// ── Color maps ───────────────────────────────────────────────────────────────

const TYPE_COLORS: Record<string, string> = {
  tumor_board:       "#F0607A",
  mdc:               "#60A5FA",
  surgical_planning: "#2DD4BF",
  grand_rounds:      "#A78BFA",
  ad_hoc:            "#F59E0B",
};

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  scheduled: { bg: "#60A5FA15", text: "#60A5FA" },
  live:      { bg: "#2DD4BF15", text: "#2DD4BF" },
  completed: { bg: "#4A506815", text: "#4A5068" },
  cancelled: { bg: "#2A2A6015", text: "#4A5068" },
};

const PARTICIPANT_ROLE_COLORS: Record<string, string> = {
  moderator: "#F59E0B",
  presenter: "#2DD4BF",
  reviewer:  "#60A5FA",
  observer:  "#9AA3BA",
};

// ── Agenda panel ─────────────────────────────────────────────────────────────

function AgendaPanel({
  sessionCases,
  canManage,
  isLocked,
  removingCaseId,
  onRemoveCase,
  manageDisabledTitle,
}: {
  sessionCases: SessionCase[];
  canManage: boolean;
  isLocked: boolean;
  removingCaseId: number | null;
  onRemoveCase: (caseId: number) => void;
  manageDisabledTitle?: string;
}) {
  const sorted = [...sessionCases].sort((a, b) => a.order - b.order);

  if (sorted.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#2A2A60] bg-[#10102A] py-8">
        <Briefcase size={20} className="mb-2 text-[var(--text-muted)]" />
        <p className="text-xs text-[#7A8298]">No cases on the agenda</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {sorted.map((sc, idx) => {
        const caseName = sc.clinical_case?.title ?? `Case #${sc.case_id}`;
        const specialty = sc.clinical_case?.specialty ?? "";
        const specialtyColor = specialty
          ? TYPE_COLORS[specialty] ?? "#7A8298"
          : "#7A8298";

        return (
          <div
            key={sc.id}
            className="flex items-center gap-3 rounded-lg border border-[#1C1C48] bg-[#16163A] p-3"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1C1C48] font-mono text-xs font-bold text-[#B4BAC8]">
              {idx + 1}
            </span>
            <div className="flex-1 min-w-0">
              <Link
                to={`/cases/${sc.case_id}`}
                className="block text-sm font-medium text-[#B4BAC8] hover:text-[#2DD4BF] transition-colors truncate"
              >
                {caseName}
              </Link>
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                {specialty && (
                  <span style={{ color: specialtyColor }}>
                    {specialty.replace(/_/g, " ")}
                  </span>
                )}
                <span>&middot;</span>
                <span className="font-mono">
                  {sc.time_allotted_minutes}m
                </span>
                {sc.presenter && (
                  <>
                    <span>&middot;</span>
                    <span>{sc.presenter.name}</span>
                  </>
                )}
              </div>
            </div>
            <span
              className="rounded-full px-2 py-0.5 text-xs font-medium capitalize"
              style={{
                backgroundColor: sc.status === "completed" ? "#2DD4BF15" : "#2A2A6020",
                color: sc.status === "completed" ? "#2DD4BF" : "#B4BAC8",
              }}
            >
              {sc.status}
            </span>
            {!isLocked && (
              <button
                type="button"
                onClick={() => onRemoveCase(sc.id)}
                disabled={!canManage || removingCaseId === sc.id}
                title={manageDisabledTitle ?? `Remove ${caseName} from agenda`}
                aria-label={`Remove ${caseName} from agenda`}
                className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--critical-bg)] hover:text-[var(--critical-light)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {removingCaseId === sc.id ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Trash2 size={14} />
                )}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Participants panel ───────────────────────────────────────────────────────

function ParticipantsPanel({
  participants,
}: {
  participants: SessionParticipant[];
}) {
  if (participants.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#2A2A60] bg-[#10102A] py-8">
        <Users size={20} className="mb-2 text-[var(--text-muted)]" />
        <p className="text-xs text-[#7A8298]">No participants yet</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {participants.map((p) => {
        const roleColor = PARTICIPANT_ROLE_COLORS[p.role] ?? "#9AA3BA";
        const initials = p.user?.name
          ? p.user.name
              .split(" ")
              .map((w) => w[0])
              .join("")
              .slice(0, 2)
              .toUpperCase()
          : "??";

        return (
          <div
            key={p.id}
            className="flex items-center gap-3 rounded-lg border border-[#1C1C48] bg-[#16163A] p-3"
          >
            {p.user?.avatar ? (
              <img
                src={p.user.avatar}
                alt={p.user.name}
                className="h-7 w-7 rounded-full"
              />
            ) : (
              <div
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[9px] font-bold"
                style={{ backgroundColor: `${roleColor}15`, color: roleColor }}
              >
                {initials}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[#B4BAC8] truncate">
                {p.user?.name ?? `User #${p.user_id}`}
              </p>
              <span
                className="text-[10px] font-medium capitalize"
                style={{ color: roleColor }}
              >
                {p.role}
              </span>
            </div>
            {p.joined_at && !p.left_at && (
              <span className="inline-flex items-center gap-1 text-[10px] text-[#2DD4BF]">
                <Radio size={8} className="animate-pulse" />
                Online
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Elapsed time hook ────────────────────────────────────────────────────────

function useElapsedTime(startedAt: string | null) {
  const [elapsed, setElapsed] = useState("");

  useEffect(() => {
    if (!startedAt) {
      setElapsed("");
      return;
    }

    const update = () => {
      const diff = Date.now() - new Date(startedAt).getTime();
      const mins = Math.floor(diff / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      setElapsed(`${mins}:${secs.toString().padStart(2, "0")}`);
    };

    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [startedAt]);

  return elapsed;
}

// ── Main page ────────────────────────────────────────────────────────────────

export default function SessionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const sessionId = parseInt(id ?? "0", 10);

  const {
    data: session,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useSession(sessionId);
  const { data: availableCasesData } = useCases({ per_page: 100 });
  const startSession = useStartSession();
  const endSession = useEndSession();
  const updateSession = useUpdateSession();
  const addSessionCase = useAddSessionCase();
  const removeSessionCase = useRemoveSessionCase();

  const [showEditForm, setShowEditForm] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState("");
  const [timeAllotted, setTimeAllotted] = useState(15);
  const [removingCaseId, setRemovingCaseId] = useState<number | null>(null);
  const [agendaError, setAgendaError] = useState<string | null>(null);

  const elapsed = useElapsedTime(session?.started_at ?? null);
  const canManageSession = Boolean(
    user && session && (isAdmin() || session.created_by === user.id),
  );
  const isAgendaLocked =
    session?.status === "completed" || session?.status === "cancelled";
  const canEditAgenda = canManageSession && !isAgendaLocked;
  const manageDisabledTitle = canManageSession
    ? undefined
    : "Only the session creator or an administrator can manage this session";

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-[var(--text-muted)]">
        <Loader2 size={24} className="animate-spin text-[var(--text-muted)]" aria-hidden="true" />
        <span>Loading session...</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate("/sessions")}
          className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] transition-colors hover:text-[#B4BAC8]"
        >
          <ArrowLeft size={12} aria-hidden="true" />
          Back to Sessions
        </button>
        <QueryErrorState
          message="Unable to load this review session. Please try again."
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        <h2 className="text-lg font-semibold text-[#E8ECF4]">Session not found</h2>
        <button
          type="button"
          onClick={() => navigate("/sessions")}
          className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#222256] bg-[#10102A] px-4 py-2 text-sm text-[#7A8298]"
        >
          <ArrowLeft size={14} />
          Back to Sessions
        </button>
      </div>
    );
  }

  const statusCfg = STATUS_COLORS[session.status] ?? { bg: "#2A2A6020", text: "#9AA3BA" };
  const typeColor = TYPE_COLORS[session.session_type] ?? "#9AA3BA";

  const scheduledDate = new Date(session.scheduled_at);
  const dateStr = scheduledDate.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const timeStr = scheduledDate.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const handleUpdate = (data: UpdateSessionData) => {
    updateSession.mutate(
      { id: sessionId, data },
      { onSuccess: () => setShowEditForm(false) },
    );
  };

  const attachedIds = new Set((session.session_cases ?? []).map((sc) => sc.case_id));
  const attachableCases = (availableCasesData?.data ?? []).filter(
    (c) => !attachedIds.has(c.id),
  );

  const handleAttachCase = () => {
    const caseIdNum = Number(selectedCaseId);
    if (!canEditAgenda || !caseIdNum) return;
    setAgendaError(null);
    const nextOrder =
      (session.session_cases ?? []).reduce((max, sc) => Math.max(max, sc.order), 0) + 1;
    addSessionCase.mutate(
      {
        sessionId,
        data: {
          case_id: caseIdNum,
          order: nextOrder,
          time_allotted_minutes: Math.max(1, Math.min(120, Number(timeAllotted) || 15)),
        },
      },
      {
        onSuccess: () => {
          setSelectedCaseId("");
          setTimeAllotted(15);
        },
        onError: () => {
          setAgendaError("Failed to attach case to session agenda.");
        },
      },
    );
  };

  const handleRemoveCase = (caseId: number) => {
    if (!canEditAgenda) return;
    setAgendaError(null);
    setRemovingCaseId(caseId);
    removeSessionCase.mutate(
      { sessionId, caseId },
      {
        onError: () => setAgendaError("Failed to remove case from session agenda."),
        onSettled: () => setRemovingCaseId(null),
      },
    );
  };

  return (
    <div className="space-y-6">
      {/* Back link */}
      <button
        type="button"
        onClick={() => navigate("/sessions")}
        className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] transition-colors hover:text-[#7A8298]"
      >
        <ArrowLeft size={12} />
        Back to Sessions
      </button>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <span
              className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
              style={{ backgroundColor: `${typeColor}15`, color: typeColor }}
            >
              {session.session_type.replace(/_/g, " ")}
            </span>
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize"
              style={{ backgroundColor: statusCfg.bg, color: statusCfg.text }}
            >
              {session.status === "live" && (
                <Radio size={8} className="animate-pulse" />
              )}
              {session.status}
            </span>
            {session.status === "live" && elapsed && (
              <span className="inline-flex items-center gap-1 font-['IBM_Plex_Mono',monospace] text-xs text-[#2DD4BF]">
                <Clock size={12} />
                {elapsed}
              </span>
            )}
          </div>

          <h1 className="text-2xl font-bold text-[#E8ECF4]">{session.title}</h1>
          {session.description && (
            <p className="mt-1 text-sm text-[#7A8298]">{session.description}</p>
          )}

          <div className="mt-2 flex items-center gap-4 text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1">
              <Calendar size={12} />
              <span className="font-['IBM_Plex_Mono',monospace]">{dateStr}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock size={12} />
              <span className="font-['IBM_Plex_Mono',monospace]">
                {timeStr} ({session.duration_minutes}m)
              </span>
            </span>
            {session.creator && (
              <span>Created by {session.creator.name}</span>
            )}
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-2">
          {session.status === "scheduled" && (
            <>
              <button
                type="button"
                onClick={() => setShowEditForm(true)}
                disabled={!canManageSession}
                title={manageDisabledTitle}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#222256] bg-[#10102A] px-3 py-2 text-sm text-[#7A8298] transition-colors hover:border-[#2A2A60] hover:text-[#B4BAC8] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Pencil size={14} />
                Edit
              </button>
              <button
                type="button"
                onClick={() => startSession.mutate(sessionId)}
                disabled={!canManageSession || startSession.isPending}
                title={manageDisabledTitle}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] px-4 py-2 text-sm font-semibold text-[#0A0A18] transition-colors hover:bg-[#25B8A5] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Play size={14} />
                {startSession.isPending ? "Starting..." : "Start Session"}
              </button>
            </>
          )}
          {session.status === "live" && (
            <button
              type="button"
              onClick={() => endSession.mutate(sessionId)}
              disabled={!canManageSession || endSession.isPending}
              title={manageDisabledTitle}
              className="btn btn-danger inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Square size={14} />
              {endSession.isPending ? "Ending..." : "End Session"}
            </button>
          )}
        </div>
      </div>

      {/* Two-column layout */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Agenda (2/3) */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Agenda
            </h2>
          </div>

          {/* Attach case to agenda (locked on completed/cancelled sessions) */}
          {isAgendaLocked ? (
            <div
              role="note"
              className="rounded-lg border border-[#1C1C48] bg-[#10102A] px-3 py-2 text-xs text-[var(--text-muted)]"
            >
              Agenda is locked because this session is {session.status}.
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#1C1C48] bg-[#10102A] p-3">
              <select
                aria-label="Select case to attach to agenda"
                value={selectedCaseId}
                onChange={(e) => setSelectedCaseId(e.target.value)}
                disabled={!canEditAgenda || addSessionCase.isPending}
                title={manageDisabledTitle}
                className="flex-1 min-w-[200px] rounded-lg border border-[#1C1C48] bg-[#0A0A18] px-3 py-1.5 text-sm text-[#E8ECF4] focus:border-[#2DD4BF] focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <option value="">
                  {attachableCases.length === 0
                    ? "No additional cases available"
                    : "Select a case to add to agenda..."}
                </option>
                {attachableCases.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.id} — {c.title}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={120}
                aria-label="Minutes allotted"
                value={timeAllotted}
                onChange={(e) => setTimeAllotted(Number(e.target.value))}
                disabled={!canEditAgenda || addSessionCase.isPending}
                title={manageDisabledTitle ?? "Time allotted (minutes)"}
                className="w-20 rounded-lg border border-[#1C1C48] bg-[#0A0A18] px-2.5 py-1.5 text-sm text-[#E8ECF4] font-mono focus:border-[#2DD4BF] focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed"
              />
              <button
                type="button"
                onClick={handleAttachCase}
                disabled={!canEditAgenda || !selectedCaseId || addSessionCase.isPending}
                title={manageDisabledTitle}
                className="btn btn-primary btn-sm inline-flex items-center gap-1.5"
              >
                {addSessionCase.isPending ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Plus size={14} />
                )}
                Add Case
              </button>
            </div>
          )}

          {agendaError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--critical-border)] bg-[var(--critical-bg)] px-3 py-2 text-xs text-[var(--critical-light)]"
            >
              {agendaError}
            </div>
          )}

          <AgendaPanel
            sessionCases={session.session_cases ?? []}
            canManage={canEditAgenda}
            isLocked={isAgendaLocked}
            removingCaseId={removingCaseId}
            onRemoveCase={handleRemoveCase}
            manageDisabledTitle={manageDisabledTitle}
          />

          {/* Session notes */}
          {session.notes && (
            <div className="rounded-lg border border-[#1C1C48] bg-[#16163A] p-4">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#7A8298]">
                Notes
              </h3>
              <p className="text-sm text-[#B4BAC8] whitespace-pre-wrap">
                {session.notes}
              </p>
            </div>
          )}
        </div>

        {/* Participants (1/3) */}
        <div className="space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#7A8298]">
            Participants
            <span className="ml-2 font-['IBM_Plex_Mono',monospace] text-[var(--text-muted)]">
              ({(session.participants ?? []).length})
            </span>
          </h2>
          <ParticipantsPanel participants={session.participants ?? []} />
        </div>
      </div>

      {/* Edit modal */}
      {showEditForm && (
        <SessionForm
          session={session}
          isPending={updateSession.isPending}
          onSubmit={handleUpdate}
          onClose={() => setShowEditForm(false)}
        />
      )}
    </div>
  );
}
