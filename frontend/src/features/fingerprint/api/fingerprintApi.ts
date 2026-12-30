import axios from "axios";
import apiClient from "@/lib/api-client";
import type {
  BatchEncodeResult,
  DimensionWeights,
  FingerprintStats,
  FusionWeightConfig,
  OutcomeAssessmentPayload,
  OutcomeTrajectory,
  PatientFingerprint,
  SearchContext,
  SimilaritySearchResponse,
} from "../types";

const BASE = "/fingerprint";

// -- Search -----------------------------------------------------------------

export async function searchSimilar(params: {
  patient_id: number;
  weights?: Partial<DimensionWeights>;
  limit?: number;
  context?: SearchContext;
}): Promise<SimilaritySearchResponse> {
  const { data } = await apiClient.post(`${BASE}/search`, params);
  return data.data;
}

// -- Fingerprint ------------------------------------------------------------

export async function getFingerprint(patientId: number): Promise<PatientFingerprint> {
  const { data } = await apiClient.get(`${BASE}/patients/${patientId}`);
  return data.data;
}

export async function encodePatient(patientId: number): Promise<PatientFingerprint> {
  const { data } = await apiClient.post(`${BASE}/patients/${patientId}/encode`);
  return data.data;
}

const MAX_BATCH = 100;

/** The number of patients done before the server stopped at one with nothing to encode. */
function stoppedAt(error: unknown): number | null {
  if (!axios.isAxiosError(error) || error.response?.status !== 422) return null;
  const body: unknown = error.response.data;
  const match = JSON.stringify(body ?? null).match(/"stopped_at_index":(\d+)/);
  return match ? Number(match[1]) : null;
}

/**
 * Encodes every patient given. The server stops at the first patient without
 * usable data, so that patient is skipped and the rest are sent again.
 */
export async function encodeBatch(patientIds: number[]): Promise<BatchEncodeResult> {
  let waiting = [...patientIds];
  let result: BatchEncodeResult = { encoded: [], skipped: [] };
  while (waiting.length > 0) {
    const batch = waiting.slice(0, MAX_BATCH);
    try {
      await apiClient.post(`${BASE}/encode-batch`, { patient_ids: batch });
      result = { ...result, encoded: [...result.encoded, ...batch] };
      waiting = waiting.slice(batch.length);
    } catch (error) {
      const index = stoppedAt(error);
      if (index === null || index >= batch.length) throw error;
      result = { encoded: [...result.encoded, ...batch.slice(0, index)], skipped: [...result.skipped, batch[index]] };
      waiting = waiting.slice(index + 1);
    }
  }
  return result;
}

// -- Outcomes ---------------------------------------------------------------

export async function getOutcome(patientId: number): Promise<OutcomeTrajectory> {
  const { data } = await apiClient.get(`${BASE}/patients/${patientId}/outcome`);
  return data.data;
}

export async function assessOutcome(
  patientId: number,
  payload: OutcomeAssessmentPayload,
): Promise<{ patient_id: number; clinician_rating: string; assessed_at: string }> {
  const { data } = await apiClient.put(`${BASE}/patients/${patientId}/outcome/assess`, payload);
  return data.data;
}

// -- Weights ----------------------------------------------------------------

type StoredWeights = Omit<FusionWeightConfig, "genomic_weight" | "volumetric_weight" | "clinical_weight">
  & Record<"genomic_weight" | "volumetric_weight" | "clinical_weight", number | string>;

/** Weights are stored as decimals, which arrive as text. */
function toWeightConfig(config: StoredWeights): FusionWeightConfig {
  return {
    ...config,
    genomic_weight: Number(config.genomic_weight),
    volumetric_weight: Number(config.volumetric_weight),
    clinical_weight: Number(config.clinical_weight),
  };
}

export async function listWeights(): Promise<FusionWeightConfig[]> {
  const { data } = await apiClient.get<{ data: StoredWeights[] }>(`${BASE}/weights`);
  return data.data.map(toWeightConfig);
}

export async function getActiveWeights(): Promise<FusionWeightConfig> {
  const { data } = await apiClient.get<{ data: StoredWeights }>(`${BASE}/weights/active`);
  return toWeightConfig(data.data);
}

// -- Stats ------------------------------------------------------------------

export async function getFingerprintStats(): Promise<FingerprintStats> {
  const { data } = await apiClient.get(`${BASE}/stats`);
  return data.data ?? data;
}
