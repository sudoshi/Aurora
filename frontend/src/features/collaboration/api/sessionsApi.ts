import apiClient from "@/lib/api-client";
import type {
  Session,
  PaginatedSessions,
  SessionFilters,
  CreateSessionData,
  UpdateSessionData,
  SessionCase,
  SessionParticipant,
  AddSessionCaseData,
  AddParticipantData,
  ParticipantRole,
  UpdateSessionCaseData,
} from "../types/session";

function unwrap<T>(raw: unknown): T {
  if (raw && typeof raw === "object" && "data" in raw && "success" in raw) {
    return (raw as { data: T }).data;
  }
  return raw as T;
}

function normalizePaginatedSessions(raw: unknown): PaginatedSessions {
  if (raw && typeof raw === "object") {
    const obj = raw as {
      data?: Session[];
      meta?: { total?: number; page?: number; current_page?: number; per_page?: number; last_page?: number };
      current_page?: number;
      last_page?: number;
      per_page?: number;
      total?: number;
    };
    if (Array.isArray(obj.data)) {
      return {
        data: obj.data,
        current_page: obj.meta?.page ?? obj.meta?.current_page ?? obj.current_page ?? 1,
        last_page: obj.meta?.last_page ?? obj.last_page ?? 1,
        per_page: obj.meta?.per_page ?? obj.per_page ?? 20,
        total: obj.meta?.total ?? obj.total ?? obj.data.length,
      };
    }
  }
  return { data: [], current_page: 1, last_page: 1, per_page: 20, total: 0 };
}

// ── Sessions CRUD ────────────────────────────────────────────────────────────

export const getSessions = (filters: SessionFilters = {}) =>
  apiClient
    .get<unknown>("/sessions", { params: filters })
    .then((r) => normalizePaginatedSessions(r.data));

export const getSession = (id: number) =>
  apiClient.get<unknown>(`/sessions/${id}`).then((r) => unwrap<Session>(r.data));

export const createSession = (data: CreateSessionData) =>
  apiClient.post<unknown>("/sessions", data).then((r) => unwrap<Session>(r.data));

export const updateSession = (id: number, data: UpdateSessionData) =>
  apiClient.put<unknown>(`/sessions/${id}`, data).then((r) => unwrap<Session>(r.data));

export const deleteSession = (id: number) =>
  apiClient.delete(`/sessions/${id}`);

// ── Session Lifecycle ────────────────────────────────────────────────────────

export const startSession = (id: number) =>
  apiClient.post<unknown>(`/sessions/${id}/start`).then((r) => unwrap<Session>(r.data));

export const endSession = (id: number) =>
  apiClient.post<unknown>(`/sessions/${id}/end`).then((r) => unwrap<Session>(r.data));

export const cancelSession = (id: number) =>
  apiClient.post<unknown>(`/sessions/${id}/cancel`).then((r) => unwrap<Session>(r.data));

// ── Session Cases ────────────────────────────────────────────────────────────

export const addSessionCase = (sessionId: number, data: AddSessionCaseData) =>
  apiClient
    .post<unknown>(`/sessions/${sessionId}/cases`, data)
    .then((r) => unwrap<SessionCase>(r.data));

export const updateSessionCase = (sessionId: number, sessionCaseId: number, data: UpdateSessionCaseData) =>
  apiClient
    .patch<unknown>(`/sessions/${sessionId}/cases/${sessionCaseId}`, data)
    .then((r) => unwrap<SessionCase>(r.data));

export const removeSessionCase = (sessionId: number, sessionCaseId: number) =>
  apiClient.delete(`/sessions/${sessionId}/cases/${sessionCaseId}`);

export const reorderSessionCases = (
  sessionId: number,
  orderedCaseIds: number[],
) =>
  apiClient
    .put<unknown>(`/sessions/${sessionId}/cases/reorder`, { case_ids: orderedCaseIds })
    .then((r) => unwrap<unknown>(r.data));

// ── Participants ─────────────────────────────────────────────────────────────

export const addParticipant = (sessionId: number, data: AddParticipantData) =>
  apiClient
    .post<unknown>(`/sessions/${sessionId}/participants`, data)
    .then((r) => unwrap<SessionParticipant>(r.data));

export const removeParticipant = (sessionId: number, userId: number) =>
  apiClient.delete(`/sessions/${sessionId}/participants/${userId}`);

export const joinSession = (sessionId: number, role?: ParticipantRole) =>
  apiClient
    .post<unknown>(`/sessions/${sessionId}/join`, role ? { role } : {})
    .then((r) => unwrap<SessionParticipant>(r.data));

export const leaveSession = (sessionId: number) =>
  apiClient.post(`/sessions/${sessionId}/leave`);
