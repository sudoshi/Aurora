import { useMutation, useQueryClient } from "@tanstack/react-query";
import { draftDecision, recordDecision } from "../api/decisionDraftApi";
import type { RecordDecisionPayload } from "../types/decisionDraft";

export function useDraftDecision(caseId: number) {
  return useMutation({
    mutationFn: () => draftDecision(caseId),
  });
}

export function useRecordDecision(caseId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: RecordDecisionPayload) => recordDecision(caseId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["decisions"] });
      void qc.invalidateQueries({ queryKey: ["cases"] });
      void qc.invalidateQueries({ queryKey: ["cases", caseId] });
    },
  });
}
