import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getSessions,
  getSession,
  createSession,
  updateSession,
  deleteSession,
  startSession,
  endSession,
  cancelSession,
  addSessionCase,
  removeSessionCase,
  reorderSessionCases,
  addParticipant,
  removeParticipant,
  updateSessionCase,
  joinSession,
  leaveSession,
} from "../api/sessionsApi";
import type {
  SessionFilters,
  CreateSessionData,
  UpdateSessionData,
  AddSessionCaseData,
  AddParticipantData,
  UpdateSessionCaseData,
} from "../types/session";

// ── Session queries ──────────────────────────────────────────────────────────

export const useSessions = (filters: SessionFilters = {}) =>
  useQuery({
    queryKey: ["sessions", filters],
    queryFn: () => getSessions(filters),
  });

export const useSession = (id: number) =>
  useQuery({
    queryKey: ["sessions", id],
    queryFn: () => getSession(id),
    select: (session) => {
      if (session.id !== id || session.session_cases?.some(item =>
        item.session_id !== id || (item.clinical_case && item.clinical_case.id !== item.case_id))) {
        throw new Error("The session and its agenda could not be verified.");
      }
      return session;
    },
    enabled: id > 0,
  });

// ── Session mutations ────────────────────────────────────────────────────────

export const useCreateSession = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateSessionData) => createSession(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
};

export const useUpdateSession = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: UpdateSessionData }) =>
      updateSession(id, data),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["sessions", variables.id] });
      qc.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
};

export const useDeleteSession = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteSession(id),
    onSuccess: (_data, id) => {
      qc.removeQueries({ queryKey: ["sessions", id] });
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
};

// ── Session lifecycle ────────────────────────────────────────────────────────

export const useStartSession = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => startSession(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
};

export const useEndSession = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => endSession(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
};

export const useCancelSession = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => cancelSession(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
};

// ── Session cases ────────────────────────────────────────────────────────────

export const useAddSessionCase = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      sessionId,
      data,
    }: {
      sessionId: number;
      data: AddSessionCaseData;
    }) => addSessionCase(sessionId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["cases"] });
    },
  });
};

export const useRemoveSessionCase = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      sessionId,
      caseId,
    }: {
      sessionId: number;
      caseId: number;
    }) => removeSessionCase(sessionId, caseId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["cases"] });
    },
  });
};

export const useReorderSessionCases = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      sessionId,
      orderedCaseIds,
    }: {
      sessionId: number;
      orderedCaseIds: number[];
    }) => reorderSessionCases(sessionId, orderedCaseIds),
    onSuccess: (_data, variables) =>
      qc.invalidateQueries({ queryKey: ["sessions", variables.sessionId] }),
  });
};

// ── Participants ─────────────────────────────────────────────────────────────

export const useAddParticipant = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      sessionId,
      data,
    }: {
      sessionId: number;
      data: AddParticipantData;
    }) => addParticipant(sessionId, data),
    onSuccess: (_data, variables) =>
      qc.invalidateQueries({ queryKey: ["sessions", variables.sessionId] }),
  });
};

export const useRemoveParticipant = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      sessionId,
      userId,
    }: {
      sessionId: number;
      userId: number;
    }) => removeParticipant(sessionId, userId),
    onSuccess: (_data, variables) =>
      qc.invalidateQueries({ queryKey: ["sessions", variables.sessionId] }),
  });
};

export const useUpdateSessionCase = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId, sessionCaseId, data }: { sessionId: number; sessionCaseId: number; data: UpdateSessionCaseData }) =>
      updateSessionCase(sessionId, sessionCaseId, data),
    onSuccess: (_data, variables) => qc.invalidateQueries({ queryKey: ["sessions", variables.sessionId] }),
  });
};

/** Joins or leaves as the signed-in user. */
export const useAttendance = (sessionId: number) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (action: "join" | "leave"): Promise<void> => {
      await (action === "join" ? joinSession(sessionId) : leaveSession(sessionId));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sessions"] }),
  });
};
