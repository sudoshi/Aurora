import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getGenomicsStats,
  listUploads,
  getUpload,
  listStagedVariants,
  uploadVariantFile,
  deleteUpload,
  matchPersons,
  importToOmop,
  listVariants,
  getPatientVariantSummary,
  listCriteria,
  createCriterion,
  updateCriterion,
  deleteCriterion,
  getClinVarStatus,
  searchClinVar,
  syncClinVar,
  annotateClinVar,
  getInteractions,
  getRadiogenomicsPanel,
  getReferenceDrugInteractions,
  getFhirReport,
  canonicalizeVariant,
  generateGenomicBriefing,
  interpretVariant,
} from "../api/genomicsApi";
import type { FileFormat, GenomeBuild, CriteriaType, GenomicBriefingRequest } from "../types";

// -- Stats ------------------------------------------------------------------

export function useGenomicsStats() {
  return useQuery({
    queryKey: ["genomics", "stats"],
    queryFn: getGenomicsStats,
    refetchInterval: (query) => {
      const byStatus = query.state.data?.uploads_by_status;
      if (!byStatus) return false;
      const activeCount = (byStatus.pending ?? 0) + (byStatus.parsing ?? 0);
      return activeCount > 0 ? 3000 : false;
    },
    refetchIntervalInBackground: false,
  });
}

// -- Uploads ----------------------------------------------------------------

export function useGenomicUploads(params?: {
  status?: string;
  per_page?: number;
  page?: number;
}) {
  return useQuery({
    queryKey: ["genomics", "uploads", params],
    queryFn: () => listUploads(params),
    refetchInterval: (query) => {
      const items = query.state.data?.data ?? [];
      const hasActive = items.some(
        (u) => u.status === "pending" || u.status === "parsing",
      );
      return hasActive ? 3000 : false;
    },
    refetchIntervalInBackground: false,
  });
}

export function useStagedVariants(uploadId: number, params: { page: number; mapping_status?: string }) {
  return useQuery({
    queryKey: ["genomics", "uploads", uploadId, "staged", params],
    queryFn: () => listStagedVariants(uploadId, params),
    enabled: uploadId > 0,
  });
}

export function useGenomicUpload(id: number) {
  return useQuery({
    queryKey: ["genomics", "uploads", id],
    queryFn: () => getUpload(id),
    enabled: id > 0,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "parsing" || status === "pending" ? 3000 : false;
    },
  });
}

export function useUploadVariantFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      file: File;
      file_format: FileFormat;
      genome_build?: GenomeBuild;
      sample_id?: string;
    }) => uploadVariantFile(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["genomics", "uploads"] });
      qc.invalidateQueries({ queryKey: ["genomics", "stats"] });
    },
  });
}

export function useDeleteUpload() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteUpload(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["genomics", "uploads"] });
      qc.invalidateQueries({ queryKey: ["genomics", "stats"] });
    },
  });
}

export function useMatchPersons() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => matchPersons(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["genomics", "uploads", id] });
      qc.invalidateQueries({ queryKey: ["genomics", "variants"] });
    },
  });
}

export function useImportToOmop() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => importToOmop(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["genomics", "uploads"] });
      qc.invalidateQueries({ queryKey: ["genomics", "uploads", id] });
      qc.invalidateQueries({ queryKey: ["genomics", "variants"] });
      qc.invalidateQueries({ queryKey: ["genomics", "stats"] });
    },
  });
}

// -- Variants ---------------------------------------------------------------

export function useGenomicVariants(params?: {
  upload_id?: number;
  person_id?: number;
  gene?: string;
  clinvar_significance?: string;
  mapping_status?: string;
  per_page?: number;
  page?: number;
}, { allPatients = false }: { allPatients?: boolean } = {}) {
  return useQuery({
    queryKey: ["genomics", "variants", params],
    queryFn: () => listVariants(params),
    // Listing every patient's variants has to be asked for, so a missing id never does it.
    enabled: allPatients || !!(params?.upload_id || params?.person_id || params?.gene),
    placeholderData: keepPreviousData,
  });
}

export function usePatientVariantSummary(patientId: number | null) {
  return useQuery({
    queryKey: ["genomics", "patient-variant-summary", patientId],
    queryFn: () => getPatientVariantSummary(patientId!),
    enabled: patientId != null && patientId > 0,
  });
}

// -- Cohort criteria --------------------------------------------------------

export function useGenomicCriteria(type?: CriteriaType) {
  return useQuery({
    queryKey: ["genomics", "criteria", type],
    queryFn: () => listCriteria(type ? { type } : undefined),
  });
}

export function useCreateCriterion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createCriterion,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["genomics", "criteria"] }),
  });
}

export function useUpdateCriterion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: number } & Parameters<typeof updateCriterion>[1]) => updateCriterion(id, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["genomics", "criteria"] }),
  });
}

export function useDeleteCriterion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteCriterion(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["genomics", "criteria"] }),
  });
}

// -- ClinVar ----------------------------------------------------------------

export function useClinVarStatus() {
  return useQuery({
    queryKey: ["genomics", "clinvar", "status"],
    queryFn: getClinVarStatus,
    staleTime: 60_000,
    refetchInterval: (query) => {
      const s = query.state.data?.sync_status;
      return s === "queued" || s === "running" ? 3000 : false;
    },
    refetchIntervalInBackground: false,
  });
}

export function useClinVarSearch(params?: {
  q?: string;
  gene?: string;
  significance?: string;
  pathogenic_only?: boolean;
  per_page?: number;
  page?: number;
}) {
  return useQuery({
    queryKey: ["genomics", "clinvar", "search", params],
    queryFn: () => searchClinVar(params),
    enabled: !!(params?.q || params?.gene || params?.significance || params?.pathogenic_only),
  });
}

export function useSyncClinVar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => syncClinVar(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["genomics", "clinvar"] });
    },
  });
}

export function useAnnotateClinVar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (uploadId: number) => annotateClinVar(uploadId),
    onSuccess: (_, uploadId) => {
      qc.invalidateQueries({ queryKey: ["genomics", "uploads"] });
      qc.invalidateQueries({ queryKey: ["genomics", "uploads", uploadId] });
      qc.invalidateQueries({ queryKey: ["genomics", "variants"] });
    },
  });
}

export function useGeneDrugInteractions(gene?: string) {
  return useQuery({
    queryKey: ["gene-drug-interactions", gene],
    queryFn: () => getInteractions(gene ? { gene } : { limit: 200 }),
    staleTime: 300_000,
  });
}

export function useRadiogenomicsPanel(patientId: number | null) {
  return useQuery({
    queryKey: ["radiogenomics-panel", patientId],
    queryFn: () => getRadiogenomicsPanel(patientId!),
    enabled: patientId != null && patientId > 0,
    staleTime: 60_000,
  });
}

export function useReferenceDrugInteractions(enabled = true) {
  return useQuery({
    queryKey: ["radiogenomics-reference"],
    queryFn: getReferenceDrugInteractions,
    staleTime: 300_000,
    enabled,
  });
}

export function useFhirReport(patientId: number, enabled: boolean) {
  return useQuery({
    queryKey: ["genomics", "fhir-report", patientId],
    queryFn: () => getFhirReport(patientId),
    enabled,
  });
}

export function useCanonicalizeVariant() {
  return useMutation({ mutationFn: canonicalizeVariant });
}

export function useGenomicBriefing() {
  return useMutation({
    mutationFn: (data: GenomicBriefingRequest) => generateGenomicBriefing(data),
  });
}

export function useVariantInterpretation() {
  return useMutation({
    mutationFn: ({ gene, variant, cancerType }: { gene: string; variant: string; cancerType?: string }) =>
      interpretVariant(gene, variant, cancerType),
  });
}
