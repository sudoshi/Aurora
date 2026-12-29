import apiClient from "@/lib/api-client";
import type { DecisionDraft, RecordDecisionPayload } from "../types/decisionDraft";

export async function draftDecision(caseId: number): Promise<DecisionDraft> {
  const { data } = await apiClient.post(`/cases/${caseId}/decisions/draft`);
  return data.data ?? data;
}

export async function recordDecision(
  caseId: number,
  payload: RecordDecisionPayload,
): Promise<unknown> {
  const { data } = await apiClient.post(`/cases/${caseId}/decisions`, payload);
  return data.data ?? data;
}
