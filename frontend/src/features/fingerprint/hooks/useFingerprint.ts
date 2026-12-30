import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/authStore";
import {
  assessOutcome,
  encodeBatch,
  encodePatient,
  getActiveWeights,
  getFingerprint,
  getFingerprintStats,
  getOutcome,
  listWeights,
  searchSimilar,
} from "../api/fingerprintApi";
import type { DimensionWeights, OutcomeAssessmentPayload, SearchContext } from "../types";

export interface FingerprintPermissions {
  canView: boolean;
  canSearch: boolean;
  canEncode: boolean;
  canAssess: boolean;
  canEncodeMany: boolean;
}

export function useFingerprintPermissions(): FingerprintPermissions {
  const user = useAuthStore((s) => s.user);
  const isSuperAdmin = Boolean(user && (user.roles ?? []).includes("super-admin"));
  const perms = user?.permissions ?? [];

  return {
    canView: Boolean(user && (isSuperAdmin || perms.includes("fingerprint.view"))),
    canSearch: Boolean(user && (isSuperAdmin || perms.includes("fingerprint.search"))),
    canEncode: Boolean(user && (isSuperAdmin || perms.includes("fingerprint.encode"))),
    canAssess: Boolean(user && (isSuperAdmin || perms.includes("fingerprint.assess"))),
    canEncodeMany: Boolean(user && (isSuperAdmin || perms.includes("fingerprint.admin"))),
  };
}

// -- Search -----------------------------------------------------------------

export function useSimilarPatients(
  params: {
    patient_id: number;
    weights?: Partial<DimensionWeights>;
    limit?: number;
    context?: SearchContext;
  },
  options?: { enabled?: boolean },
) {
  const { canView, canSearch } = useFingerprintPermissions();

  return useQuery({
    queryKey: ["fingerprint", "search", params],
    queryFn: () => searchSimilar(params),
    select: (response) => {
      const source = response.meta?.query_patient_id;
      if ((source !== undefined && source !== params.patient_id) ||
        response.results.some(match => match.patient && match.patient.id !== match.patient_id)) {
        throw new Error("The matches could not be verified against the requested record.");
      }
      return response;
    },
    enabled: canView && canSearch && params.patient_id > 0 && (options?.enabled ?? true),
    refetchOnWindowFocus: false, // POST endpoint logs searches — avoid duplicate audit entries
    staleTime: 5 * 60 * 1000, // 5 minutes — similarity results don't change frequently
  });
}

// -- Fingerprint ------------------------------------------------------------

export function usePatientFingerprint(
  patientId: number,
  options?: { enabled?: boolean },
) {
  const { canView } = useFingerprintPermissions();

  return useQuery({
    queryKey: ["fingerprint", "patient", patientId],
    queryFn: () => getFingerprint(patientId),
    select: (data) => {
      if (data.patient_id !== patientId) throw new Error("The fingerprint belongs to another patient.");
      return data;
    },
    enabled: canView && patientId > 0 && (options?.enabled ?? true),
  });
}

export function useEncodePatient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patientId: number) => encodePatient(patientId),
    onSuccess: (encoded, patientId) => {
      if (encoded && typeof encoded === "object") {
        qc.setQueryData(["fingerprint", "patient", patientId], encoded);
      }
      qc.invalidateQueries({ queryKey: ["fingerprint", "patient", patientId] });
      qc.invalidateQueries({ queryKey: ["fingerprint", "search"] });
      qc.invalidateQueries({ queryKey: ["fingerprint", "stats"] });
    },
  });
}

export function useEncodeBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patientIds: number[]) => encodeBatch(patientIds),
    // A batch that fails part of the way has still encoded the patients before it.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["fingerprint"] });
    },
  });
}

// -- Outcomes ---------------------------------------------------------------

export function usePatientOutcome(
  patientId: number,
  options?: { enabled?: boolean },
) {
  const { canView } = useFingerprintPermissions();

  return useQuery({
    queryKey: ["fingerprint", "outcome", patientId],
    queryFn: () => getOutcome(patientId),
    select: (data) => {
      if (data.patient_id !== patientId) throw new Error("The outcome belongs to another patient.");
      return data;
    },
    enabled: canView && patientId > 0 && (options?.enabled ?? true),
  });
}

export function useAssessOutcome() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ patientId, payload }: { patientId: number; payload: OutcomeAssessmentPayload }) =>
      assessOutcome(patientId, payload),
    onSuccess: (_data, { patientId }) => {
      qc.invalidateQueries({ queryKey: ["fingerprint", "outcome", patientId] });
      qc.invalidateQueries({ queryKey: ["fingerprint", "search"] });
      qc.invalidateQueries({ queryKey: ["fingerprint", "stats"] });
    },
  });
}

// -- Weights ----------------------------------------------------------------

export function useWeightPresets(options?: { enabled?: boolean }) {
  const { canView } = useFingerprintPermissions();

  return useQuery({
    queryKey: ["fingerprint", "weights"],
    queryFn: listWeights,
    enabled: canView && (options?.enabled ?? true),
  });
}

export function useActiveWeights(options?: { enabled?: boolean }) {
  const { canView } = useFingerprintPermissions();

  return useQuery({
    queryKey: ["fingerprint", "weights", "active"],
    queryFn: getActiveWeights,
    enabled: canView && (options?.enabled ?? true),
  });
}

// -- Stats ------------------------------------------------------------------

export function useFingerprintStats(options?: { enabled?: boolean }) {
  const { canView } = useFingerprintPermissions();

  return useQuery({
    queryKey: ["fingerprint", "stats"],
    queryFn: getFingerprintStats,
    enabled: canView && (options?.enabled ?? true),
  });
}
