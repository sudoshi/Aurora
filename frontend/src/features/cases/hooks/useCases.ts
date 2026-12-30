import { useEffect, useState } from "react";
import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getCases,
  getCase,
  createCase,
  updateCase,
  updateCaseWithMeta,
  transitionCase,
  deleteCase,
  searchTeamCandidates,
  addTeamMember,
  removeTeamMember,
  restoreCase,
  getDiscussions,
  attachToDiscussion,
  createDiscussion,
  getAnnotations,
  createAnnotation,
  getDocuments,
  uploadDocument,
  deleteDocument,
  downloadDocument,
} from "../api/casesApi";
import type {
  CaseFilters,
  CreateCaseData,
  UpdateCaseData,
  CreateAnnotationData,
  TeamMemberRole,
} from "../types/case";

// ── Case queries ─────────────────────────────────────────────────────────────

export const useCases = (filters: CaseFilters = {}) =>
  useQuery({
    queryKey: ["cases", filters],
    queryFn: () => getCases(filters),
    placeholderData: keepPreviousData,
  });

export const useCase = (id: number) =>
  useQuery({
    queryKey: ["cases", id],
    queryFn: () => getCase(id),
    select: (record) => {
      // This endpoint includes the patient relation. An explicitly unlinked
      // case is valid. A conflicting or missing linked record is unsafe.
      if (record.id !== id || (record.patient?.id ?? null) !== record.patient_id) {
        throw new Error("The case and patient could not be verified.");
      }
      return record;
    },
    enabled: Number.isSafeInteger(id) && id > 0,
  });

// ── Case mutations ───────────────────────────────────────────────────────────

export const useCreateCase = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateCaseData) => createCase(data),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["workspace"] });
      return qc.invalidateQueries({ queryKey: ["cases"] });
    },
  });
};

export const useUpdateCase = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: UpdateCaseData }) =>
      updateCase(id, data),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: ["cases"] });
      qc.invalidateQueries({ queryKey: ["cases", variables.id] });
    },
  });
};

export const useUpdateCaseWithMeta = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: UpdateCaseData }) =>
      updateCaseWithMeta(id, data),
    onSuccess: () => {
      // The roster and Today both display the current patient-to-case link.
      void qc.invalidateQueries({ queryKey: ["workspace"] });
      // Keep the edit pending until the case header has refreshed too.
      return qc.invalidateQueries({ queryKey: ["cases"] });
    },
  });
};

export const useTransitionCase = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, from, to }: { id: number; from: string; to: string }) =>
      transitionCase(id, { from, to }),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: ["cases"] });
      qc.invalidateQueries({ queryKey: ["cases", variables.id] });
    },
  });
};

export const useDeleteCase = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteCase(id),
    onSuccess: (_data, id) => {
      // Dropped first, so the open page does not ask for a case that is gone.
      qc.removeQueries({ queryKey: ["cases", id] });
      qc.invalidateQueries({ queryKey: ["cases"] });
      qc.invalidateQueries({ queryKey: ["workspace"] });
    },
  });
};

// ── Team member queries & mutations ──────────────────────────────────────────

export const useTeamCandidates = (caseId: number, query: string) => {
  const trimmed = query.trim();
  const [debounced, setDebounced] = useState(trimmed);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(trimmed), 250);
    return () => clearTimeout(timer);
  }, [trimmed]);

  const valid = debounced.length >= 2 && debounced.length <= 80;

  return useQuery({
    queryKey: ["cases", caseId, "team-candidates", debounced],
    queryFn: () => searchTeamCandidates(caseId, debounced),
    enabled: caseId > 0 && valid,
    staleTime: 30_000,
  });
};

export const useAddTeamMember = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      caseId,
      userId,
      role,
    }: {
      caseId: number;
      userId: number;
      role: TeamMemberRole;
    }) => addTeamMember(caseId, userId, role),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: ["cases", variables.caseId] });
      qc.invalidateQueries({ queryKey: ["cases", variables.caseId, "team-candidates"] });
    },
  });
};

export const useRemoveTeamMember = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ caseId, userId }: { caseId: number; userId: number }) =>
      removeTeamMember(caseId, userId),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: ["cases", variables.caseId] });
      qc.invalidateQueries({ queryKey: ["cases", variables.caseId, "team-candidates"] });
    },
  });
};

export const useRestoreCase = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: restoreCase,
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["cases"] }); },
  });
};

// ── Discussion queries & mutations ───────────────────────────────────────────

export const useCaseDiscussions = (caseId: number) =>
  useQuery({
    queryKey: ["cases", caseId, "discussions"],
    queryFn: () => getDiscussions(caseId),
    enabled: caseId > 0,
  });

export const useCreateDiscussion = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      caseId,
      content,
      parentId,
    }: {
      caseId: number;
      content: string;
      parentId?: number;
    }) => createDiscussion(caseId, content, parentId),
    onSuccess: (_data, variables) =>
      qc.invalidateQueries({ queryKey: ["cases", variables.caseId] }),
  });
};

/** Attaches files one by one and returns those the server refused, with the reason. */
export const useAttachToDiscussion = (caseId: number) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ discussionId, files }: { discussionId: number; files: File[] }) => {
      const refused: { file: File; error: unknown }[] = [];
      for (const file of files) {
        try { await attachToDiscussion(discussionId, file); } catch (error) { refused.push({ file, error }); }
      }
      return refused;
    },
    onSettled: () => { void qc.invalidateQueries({ queryKey: ["cases", caseId] }); },
  });
};

// ── Annotation queries & mutations ───────────────────────────────────────────

export const useCaseAnnotations = (caseId: number) =>
  useQuery({
    queryKey: ["cases", caseId, "annotations"],
    queryFn: () => getAnnotations(caseId),
    enabled: caseId > 0,
  });

export const useCreateAnnotation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      caseId,
      data,
    }: {
      caseId: number;
      data: CreateAnnotationData;
    }) => createAnnotation(caseId, data),
    onSuccess: (_data, variables) =>
      qc.invalidateQueries({ queryKey: ["cases", variables.caseId] }),
  });
};

// ── Document queries & mutations ─────────────────────────────────────────────

export const useCaseDocuments = (caseId: number) =>
  useQuery({
    queryKey: ["cases", caseId, "documents"],
    queryFn: () => getDocuments(caseId),
    enabled: caseId > 0,
  });

export const useUploadDocument = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      caseId,
      file,
      documentType,
      description,
    }: {
      caseId: number;
      file: File;
      documentType: string;
      description?: string;
    }) => uploadDocument(caseId, file, documentType, description),
    onSuccess: (_data, variables) =>
      qc.invalidateQueries({ queryKey: ["cases", variables.caseId] }),
  });
};

export const useDeleteDocument = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (documentId: number) => deleteDocument(documentId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cases"] }),
  });
};

export const useDownloadDocument = () =>
  useMutation({ mutationFn: (document: { id: number; filename: string }) => downloadDocument(document) });
