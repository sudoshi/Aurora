import { useMutation } from "@tanstack/react-query";
import {
  matchTrials,
  matchRareDiseases,
  checkGuidelines,
  checkDrugInteractions,
  interpretVariant,
  calculatePrognosticScores,
} from "../api/decisionSupportApi";
import type { PatientContext } from "../types/decision-support";

// All six decision-support tools run on explicit clinician action so selecting
// a patient or switching tabs never fires an unsolicited LLM request.

export function useTrialMatch() {
  return useMutation({
    mutationFn: ({
      patientContext,
      conditionFocus,
    }: {
      patientContext: PatientContext;
      conditionFocus?: string;
    }) => matchTrials(patientContext, conditionFocus),
  });
}

export function useGuidelineCheck() {
  return useMutation({
    mutationFn: ({
      recommendation,
      patientContext,
      guideline,
    }: {
      recommendation: string;
      patientContext: PatientContext;
      guideline?: string;
    }) => checkGuidelines(recommendation, patientContext, guideline),
  });
}

export function useDrugInteractionCheck() {
  return useMutation({
    mutationFn: ({
      medications,
      proposedMedication,
    }: {
      medications: string[];
      proposedMedication?: string;
    }) => checkDrugInteractions(medications, proposedMedication),
  });
}

export function useVariantInterpretation() {
  return useMutation({
    mutationFn: ({
      gene,
      variant,
      cancerType,
    }: {
      gene: string;
      variant: string;
      cancerType?: string;
    }) => interpretVariant(gene, variant, cancerType),
  });
}

export function usePrognosticScores() {
  return useMutation({
    mutationFn: (patientData: PatientContext) =>
      calculatePrognosticScores(patientData),
  });
}

export function useRareDiseaseMatch() {
  return useMutation({
    mutationFn: ({ symptoms, patientContext }: { symptoms: string[]; patientContext: PatientContext }) => matchRareDiseases(symptoms, patientContext),
  });
}
