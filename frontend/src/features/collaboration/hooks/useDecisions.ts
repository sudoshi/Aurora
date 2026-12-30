import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getDecisions,
  getDecision,
  createDecision,
  updateDecision,
  finalizeDecision,
  castVote,
  getVotes,
  getFollowUps,
  createFollowUp,
  updateFollowUp,
  getDecisionDashboard,
} from "../api/decisionsApi";
import type {
  DecisionFilters,
  CreateDecisionData,
  UpdateDecisionData,
  UpdateFollowUpData,
  CastVoteData,
  CreateFollowUpData,
} from "../types/decision";

// ── Decision queries ─────────────────────────────────────────────────────────

export const useDecisions = (filters: DecisionFilters = {}, enabled = true) =>
  useQuery({
    queryKey: ["decisions", filters],
    queryFn: () => getDecisions(filters),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useDecision = (id: number) =>
  useQuery({
    queryKey: ["decisions", id],
    queryFn: () => getDecision(id),
    enabled: id > 0,
  });

export const useDecisionDashboard = () =>
  useQuery({
    queryKey: ["decisions", "dashboard"],
    queryFn: getDecisionDashboard,
  });

// ── Decision mutations ───────────────────────────────────────────────────────

export const useCreateDecision = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateDecisionData) => createDecision(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["decisions"] });
      qc.invalidateQueries({ queryKey: ["cases"] });
      qc.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
};

export const useUpdateDecision = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: UpdateDecisionData }) => updateDecision(id, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["decisions"] }),
  });
};

export const useFinalizeDecision = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      input:
        | number
        | { decisionId: number; status?: "approved" | "rejected" | "deferred" },
    ) =>
      typeof input === "number"
        ? finalizeDecision(input, "approved")
        : finalizeDecision(input.decisionId, input.status ?? "approved"),
    onSuccess: (_data, input) => {
      const id = typeof input === "number" ? input : input.decisionId;
      qc.invalidateQueries({ queryKey: ["decisions"] });
      qc.invalidateQueries({ queryKey: ["decisions", id] });
      qc.invalidateQueries({ queryKey: ["cases"] });
      qc.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
};

// ── Votes ────────────────────────────────────────────────────────────────────

export const useDecisionVotes = (decisionId: number) =>
  useQuery({
    queryKey: ["decisions", decisionId, "votes"],
    queryFn: () => getVotes(decisionId),
    enabled: decisionId > 0,
  });

export const useCastVote = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      decisionId,
      data,
    }: {
      decisionId: number;
      data: CastVoteData;
    }) => castVote(decisionId, data),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: ["decisions"] });
      qc.invalidateQueries({ queryKey: ["decisions", variables.decisionId] });
      qc.invalidateQueries({
        queryKey: ["decisions", variables.decisionId, "votes"],
      });
      qc.invalidateQueries({ queryKey: ["cases"] });
      qc.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
};

// ── Follow-ups ───────────────────────────────────────────────────────────────

export const useFollowUps = (decisionId: number) =>
  useQuery({
    queryKey: ["decisions", decisionId, "follow-ups"],
    queryFn: () => getFollowUps(decisionId),
    enabled: decisionId > 0,
  });

export const useCreateFollowUp = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      decisionId,
      data,
    }: {
      decisionId: number;
      data: CreateFollowUpData;
    }) => createFollowUp(decisionId, data),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: ["decisions"] });
      qc.invalidateQueries({
        queryKey: ["decisions", variables.decisionId, "follow-ups"],
      });
      qc.invalidateQueries({ queryKey: ["cases"] });
      qc.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
};

export const useUpdateFollowUpStatus = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      followUpId,
      status,
    }: {
      followUpId: number;
      status: string;
    }) => updateFollowUp(followUpId, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["decisions"] });
      qc.invalidateQueries({ queryKey: ["cases"] });
      qc.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
};

export const useUpdateFollowUp = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ followUpId, data }: { followUpId: number; data: UpdateFollowUpData }) => updateFollowUp(followUpId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["decisions"] });
      qc.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
};
