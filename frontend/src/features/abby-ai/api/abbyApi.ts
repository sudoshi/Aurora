import apiClient from "@/lib/api-client";
import type {
  AbbyAnalyzeRequest,
  AbbyAnalyzeResponse,
  AbbySuggestRequest,
  AbbySuggestResponse,
  AbbyExplainResponse,
  AbbyRefineRequest,
} from "../types/abby";
import type { AbbyProfileResponse, AbbyProfileUpdateRequest } from "../types/memory";

const BASE = "/abby";

const EXPERIMENTAL_UNAVAILABLE_MESSAGE =
  "Experimental Abby expression tooling is currently unavailable. Use Abby Chat instead.";

export async function analyzeCase(
  _data: AbbyAnalyzeRequest,
): Promise<AbbyAnalyzeResponse> {
  void _data;
  throw new Error(EXPERIMENTAL_UNAVAILABLE_MESSAGE);
}

export async function suggestFindings(
  _data: AbbySuggestRequest,
): Promise<AbbySuggestResponse> {
  void _data;
  throw new Error(EXPERIMENTAL_UNAVAILABLE_MESSAGE);
}

export async function explainExpression(
  _expression: Record<string, unknown>,
): Promise<AbbyExplainResponse> {
  void _expression;
  throw new Error(EXPERIMENTAL_UNAVAILABLE_MESSAGE);
}

export async function refineAnalysis(
  _data: AbbyRefineRequest,
): Promise<AbbyAnalyzeResponse> {
  void _data;
  throw new Error(EXPERIMENTAL_UNAVAILABLE_MESSAGE);
}

export async function fetchAbbyProfile(): Promise<AbbyProfileResponse> {
  const { data } = await apiClient.get<AbbyProfileResponse>(`${BASE}/profile`);
  return data;
}

export async function updateAbbyProfile(
  payload: AbbyProfileUpdateRequest,
): Promise<AbbyProfileResponse> {
  const { data } = await apiClient.put<AbbyProfileResponse>(`${BASE}/profile`, payload);
  return data;
}

export async function resetAbbyProfile(): Promise<void> {
  await apiClient.post(`${BASE}/profile/reset`);
}
