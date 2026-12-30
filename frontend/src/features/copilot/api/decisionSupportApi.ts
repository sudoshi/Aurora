import apiClient from "@/lib/api-client";
import type {
  TrialMatchResponse,
  GuidelineCheckResponse,
  DrugInteractionResponse,
  VariantInterpretResponse,
  PrognosticResponse,
  PatientContext,
  RareDiseaseMatchResponse,
} from "../types/decision-support";

function unwrap<T>(raw: unknown): T {
  if (raw && typeof raw === "object" && "data" in raw && "success" in raw) {
    return (raw as { data: T }).data;
  }
  return raw as T;
}

// ---------------------------------------------------------------------------
// 1. Trial matching — POST /ai/decision-support/trial-match
// ---------------------------------------------------------------------------

export async function matchTrials(
  patientContext: PatientContext,
  conditionFocus?: string,
): Promise<TrialMatchResponse> {
  const { data } = await apiClient.post<unknown>("/ai/decision-support/trial-match", {
    patient_id: patientContext.patient_id,
    condition_focus: conditionFocus ?? null,
    diagnosis: patientContext.conditions[0] ?? null,
    prior_treatments: patientContext.medications,
    age: patientContext.age ?? null,
    sex: patientContext.sex ?? null,
  });
  const payload = unwrap<Partial<TrialMatchResponse> & { trials?: TrialMatchResponse["suggestions"] }>(data);
  return {
    patient_id: payload.patient_id ?? patientContext.patient_id,
    suggestions: payload.suggestions ?? payload.trials ?? [],
    error: payload.error ?? null,
    evidence_grade: payload.evidence_grade,
    disclaimer: payload.disclaimer,
    ai_status: payload.ai_status ?? "ok",
  };
}

// ---------------------------------------------------------------------------
// 2. Guideline concordance — POST /ai/decision-support/guidelines
// ---------------------------------------------------------------------------

export async function checkGuidelines(
  recommendation: string,
  patientContext: PatientContext,
  guideline?: string,
): Promise<GuidelineCheckResponse> {
  const { data } = await apiClient.post<unknown>("/ai/decision-support/guidelines", {
    recommendation,
    patient_context: patientContext,
    guideline: guideline ?? null,
  });
  const payload = unwrap<GuidelineCheckResponse>(data);
  return {
    result: payload.result ?? null,
    error: payload.error ?? null,
    evidence_grade: payload.evidence_grade,
    disclaimer: payload.disclaimer,
    ai_status: payload.ai_status ?? "ok",
  };
}

// ---------------------------------------------------------------------------
// 3. Drug interactions — POST /ai/decision-support/drug-interactions
// ---------------------------------------------------------------------------

export async function checkDrugInteractions(
  medications: string[],
  proposedMedication?: string,
): Promise<DrugInteractionResponse> {
  const { data } = await apiClient.post<unknown>("/ai/decision-support/drug-interactions", {
    medications,
    proposed_medication: proposedMedication ?? null,
  });
  const payload = unwrap<DrugInteractionResponse>(data);
  return {
    interactions: payload.interactions ?? [],
    error: payload.error ?? null,
    evidence_grade: payload.evidence_grade,
    disclaimer: payload.disclaimer,
    ai_status: payload.ai_status ?? "ok",
  };
}

// ---------------------------------------------------------------------------
// 4. Genomic variant interpretation — POST /ai/decision-support/variant-interpret
// ---------------------------------------------------------------------------

export async function interpretVariant(
  gene: string,
  variant: string,
  cancerType?: string,
): Promise<VariantInterpretResponse> {
  const { data } = await apiClient.post<unknown>("/ai/decision-support/variant-interpret", {
    gene,
    variant,
    cancer_type: cancerType ?? null,
  });
  const payload = unwrap<VariantInterpretResponse>(data);
  return {
    interpretation: payload.interpretation ?? null,
    error: payload.error ?? null,
    evidence_grade: payload.evidence_grade,
    disclaimer: payload.disclaimer,
    ai_status: payload.ai_status ?? "ok",
  };
}

// ---------------------------------------------------------------------------
// 5. Prognostic scores — POST /ai/decision-support/prognosis
// ---------------------------------------------------------------------------

export async function calculatePrognosticScores(
  patientData: PatientContext,
): Promise<PrognosticResponse> {
  const { data } = await apiClient.post<unknown>("/ai/decision-support/prognosis", {
    patient_data: patientData,
  });
  const payload = unwrap<PrognosticResponse>(data);
  return {
    scores: payload.scores ?? [],
    error: payload.error ?? null,
    evidence_grade: payload.evidence_grade,
    disclaimer: payload.disclaimer,
    ai_status: payload.ai_status ?? "ok",
  };
}

// ---------------------------------------------------------------------------
// 6. Rare disease matching — POST /ai/decision-support/rare-disease
// ---------------------------------------------------------------------------

export async function matchRareDiseases(symptoms: string[], patientContext: PatientContext): Promise<RareDiseaseMatchResponse> {
  const { data } = await apiClient.post<unknown>("/ai/decision-support/rare-disease", { symptoms, patient_context: patientContext });
  const payload = unwrap<Partial<RareDiseaseMatchResponse>>(data);
  return { ...payload, matches: payload.matches ?? [], ai_status: payload.ai_status ?? "ok" };
}
