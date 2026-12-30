import apiClient from "@/lib/api-client";
import type {
  Decision,
  PaginatedDecisions,
  DecisionFilters,
  CreateDecisionData,
  DecisionVote,
  CastVoteData,
  FollowUp,
  CreateFollowUpData,
  UpdateDecisionData,
  UpdateFollowUpData,
} from "../types/decision";

function unwrap<T>(raw: unknown): T {
  if (raw && typeof raw === "object" && "data" in raw && "success" in raw) {
    return (raw as { data: T }).data;
  }
  return raw as T;
}

function normalizePaginatedDecisions(raw: unknown): PaginatedDecisions {
  if (Array.isArray(raw)) {
    return {
      data: raw as Decision[],
      current_page: 1,
      last_page: 1,
      per_page: raw.length,
      total: raw.length,
    };
  }
  if (raw && typeof raw === "object") {
    const obj = raw as {
      success?: boolean;
      data?: Decision[] | PaginatedDecisions;
      meta?: { total?: number; page?: number; current_page?: number; per_page?: number; last_page?: number };
      current_page?: number;
      last_page?: number;
      per_page?: number;
      total?: number;
    };
    // ApiResponse::paginated => { success, data: Decision[], meta: { total, page, per_page, last_page } }
    if (Array.isArray(obj.data)) {
      return {
        data: obj.data,
        current_page: obj.meta?.page ?? obj.meta?.current_page ?? obj.current_page ?? 1,
        last_page: obj.meta?.last_page ?? obj.last_page ?? 1,
        per_page: obj.meta?.per_page ?? obj.per_page ?? 20,
        total: obj.meta?.total ?? obj.total ?? obj.data.length,
      };
    }
    // ApiResponse::success($paginator) => { success, data: { data: Decision[], current_page, ... } }
    if (obj.data && typeof obj.data === "object" && Array.isArray(obj.data.data)) {
      return obj.data;
    }
  }
  return { data: [], current_page: 1, last_page: 1, per_page: 20, total: 0 };
}

// ── Decisions CRUD ───────────────────────────────────────────────────────────

export const getDecisions = (filters: DecisionFilters = {}): Promise<PaginatedDecisions> => {
  if (filters.case_id) {
    return apiClient
      .get<unknown>(`/cases/${filters.case_id}/decisions`, {
        params: { ...filters, case_id: undefined },
      })
      .then((r) => normalizePaginatedDecisions(r.data));
  }
  return apiClient
    .get<unknown>("/decisions/dashboard", { params: filters })
    .then((r) => normalizePaginatedDecisions(r.data));
};

export const getDecision = (id: number) =>
  apiClient.get<unknown>(`/decisions/${id}`).then((r) => unwrap<Decision>(r.data));

export const createDecision = (data: CreateDecisionData) =>
  apiClient
    .post<unknown>(`/cases/${data.case_id}/decisions`, data)
    .then((r) => unwrap<Decision>(r.data));

/** Status is not part of this: the API changes it only through finalizeDecision. */
export const updateDecision = (id: number, data: UpdateDecisionData) =>
  apiClient
    .patch<unknown>(`/decisions/${id}`, data)
    .then((r) => unwrap<Decision>(r.data));

export const finalizeDecision = (
  id: number,
  status: "approved" | "rejected" | "deferred" = "approved",
) =>
  apiClient
    .post<unknown>(`/decisions/${id}/finalize`, { status })
    .then((r) => unwrap<Decision>(r.data));

// ── Votes ────────────────────────────────────────────────────────────────────

export const castVote = (decisionId: number, data: CastVoteData) =>
  apiClient
    .post<unknown>(`/decisions/${decisionId}/vote`, data)
    .then((r) => unwrap<DecisionVote>(r.data));

export const getVotes = (decisionId: number) =>
  apiClient
    .get<unknown>(`/decisions/${decisionId}/votes`)
    .then((r) => unwrap<DecisionVote[]>(r.data));

// ── Follow-ups ───────────────────────────────────────────────────────────────

export const getFollowUps = (decisionId: number) =>
  apiClient
    .get<unknown>(`/decisions/${decisionId}/follow-ups`)
    .then((r) => unwrap<FollowUp[]>(r.data));

export const createFollowUp = (decisionId: number, data: CreateFollowUpData) =>
  apiClient
    .post<unknown>(`/decisions/${decisionId}/follow-ups`, data)
    .then((r) => unwrap<FollowUp>(r.data));

export const updateFollowUp = (followUpId: number, data: UpdateFollowUpData) =>
  apiClient
    .patch<unknown>(`/follow-ups/${followUpId}`, data)
    .then((r) => unwrap<FollowUp>(r.data));

// ── Dashboard ────────────────────────────────────────────────────────────────

export interface DecisionDashboardData {
  recent_decisions: Decision[];
  pending_follow_ups: FollowUp[];
  stats: {
    approved: number;
    pending: number;
    deferred: number;
    total: number;
  };
}

export const getDecisionDashboard = (): Promise<DecisionDashboardData> =>
  apiClient.get<unknown>("/decisions/dashboard").then((r) => {
    const raw = unwrap<unknown>(r.data);
    // Pre-aggregated shape if provided
    if (
      raw &&
      typeof raw === "object" &&
      "recent_decisions" in raw &&
      "stats" in raw
    ) {
      return raw as DecisionDashboardData;
    }

    // Laravel DecisionController::dashboard returns ApiResponse::success($paginator)
    const paginated = normalizePaginatedDecisions(r.data);
    const decisions = paginated.data;
    const pendingFollowUps = decisions.flatMap((d) =>
      (d.follow_ups ?? []).filter((fu) => fu.status === "pending"),
    );
    const approved = decisions.filter((d) => d.status === "approved").length;
    const deferred = decisions.filter((d) => d.status === "deferred").length;
    const pending = decisions.filter(
      (d) => d.status === "proposed" || d.status === "under_review",
    ).length;

    return {
      recent_decisions: decisions,
      pending_follow_ups: pendingFollowUps,
      stats: {
        approved,
        pending,
        deferred,
        total: paginated.total ?? decisions.length,
      },
    };
  });
