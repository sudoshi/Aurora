import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { acknowledgeKbAlert, getKbAlertWorklist, getPatientKbAlerts } from "../api/reanalysisApi";
import type { KbAlertFilters, KbAlertResolution, KbAlertStatus, KbChangeAlert } from "../types";

const KEY = "reanalysis";

export function usePatientKbAlerts(patientId: number, status?: KbAlertStatus) {
  return useQuery({
    queryKey: [KEY, "patient", patientId, status],
    queryFn: () => getPatientKbAlerts(patientId, status),
    enabled: Number.isFinite(patientId) && patientId > 0,
  });
}

export function useKbAlertWorklist(filters: KbAlertFilters = {}) {
  return useQuery({
    queryKey: [KEY, "worklist", filters],
    queryFn: () => getKbAlertWorklist(filters),
    placeholderData: keepPreviousData,
  });
}

export function useAcknowledgeKbAlert(patientId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { alertId: number; status: KbAlertResolution; resolution_note?: string }) =>
      acknowledgeKbAlert(payload.alertId, { status: payload.status, resolution_note: payload.resolution_note }),
    onSuccess: (updated, payload) => {
      // The patient list is updated from the response, so a slow refetch cannot bring the alert back.
      qc.setQueriesData<KbChangeAlert[]>({ queryKey: [KEY, "patient", patientId] }, (old) =>
        old?.map((a) => (a.id === payload.alertId ? { ...a, status: updated.status ?? payload.status, resolution_note: payload.resolution_note ?? null } : a)),
      );
      void qc.invalidateQueries({ queryKey: [KEY, "worklist"] });
      void qc.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: () => {
      void qc.invalidateQueries({ queryKey: [KEY, "patient", patientId] });
    },
  });
}
