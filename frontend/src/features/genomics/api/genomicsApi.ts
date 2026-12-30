import apiClient from "@/lib/api-client";
import type {
  GenomicUpload,
  GenomicVariant,
  PatientVariantSummary,
  GenomicCohortCriterion,
  GenomicsStats,
  PaginatedResponse,
  FileFormat,
  GenomeBuild,
  CriteriaType,
  ClinVarVariant,
  ClinVarStatus,
  GeneDrugInteraction,
  GenomicBriefingRequest,
  GenomicBriefingResponse,
  RadiogenomicsPanel,
  GenomicOperation,
  GenomicMatchResult,
  GenomicImportResult,
  GenomicClinVarAnnotationResult,
  VariantDrugCorrelation,
  ReferenceDrugInteraction,
  FhirReport,
  VariantCanonicalId,
  StagedVariant,
} from "../types";

const BASE = "/genomics";

// -- Stats ------------------------------------------------------------------

export async function getGenomicsStats(): Promise<GenomicsStats> {
  const { data } = await apiClient.get(`${BASE}/stats`);
  return data.data ?? data;
}

// -- Uploads ----------------------------------------------------------------

export async function listUploads(params?: {
  status?: string;
  per_page?: number;
  page?: number;
}): Promise<PaginatedResponse<GenomicUpload>> {
  const { data } = await apiClient.get<{
    data?: GenomicUpload[];
    meta?: { total?: number; page?: number; current_page?: number; per_page?: number; last_page?: number };
    total?: number;
    current_page?: number;
    per_page?: number;
    last_page?: number;
  }>(`${BASE}/uploads`, { params });

  const items = Array.isArray(data?.data) ? data.data : [];
  return {
    data: items,
    total: data?.meta?.total ?? data?.total ?? items.length,
    current_page: data?.meta?.page ?? data?.meta?.current_page ?? data?.current_page ?? 1,
    per_page: data?.meta?.per_page ?? data?.per_page ?? params?.per_page ?? 25,
    last_page: data?.meta?.last_page ?? data?.last_page ?? 1,
  };
}

export async function uploadVariantFile(payload: {
  file: File;
  file_format: FileFormat;
  genome_build?: GenomeBuild;
  sample_id?: string;
}): Promise<GenomicUpload> {
  const form = new FormData();
  form.append("file", payload.file);
  form.append("file_format", payload.file_format);
  if (payload.genome_build) form.append("genome_build", payload.genome_build);
  if (payload.sample_id) form.append("sample_id", payload.sample_id);

  const { data } = await apiClient.post(`${BASE}/uploads`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data.data;
}

export async function getUpload(id: number): Promise<GenomicUpload> {
  const { data } = await apiClient.get(`${BASE}/uploads/${id}`);
  return data.data;
}

/** Rows of an uploaded file that are not yet in a patient record. */
export async function listStagedVariants(id: number, params: { page: number; mapping_status?: string }): Promise<{ data: StagedVariant[]; total: number; last_page: number }> {
  const { data } = await apiClient.get<{ data: StagedVariant[]; meta: { total: number; last_page: number } }>(`${BASE}/uploads/${id}/staged-variants`, { params });
  return { data: data.data, total: data.meta.total, last_page: data.meta.last_page };
}

export async function deleteUpload(id: number): Promise<void> {
  await apiClient.delete(`${BASE}/uploads/${id}`);
}

export async function matchPersons(
  id: number
): Promise<{ operation: GenomicOperation; upload: GenomicUpload; result: GenomicMatchResult }> {
  const { data } = await apiClient.post(`${BASE}/uploads/${id}/match-persons`);
  return data.data;
}

export async function importToOmop(
  id: number
): Promise<{ operation: GenomicOperation; upload: GenomicUpload; result: GenomicImportResult }> {
  const { data } = await apiClient.post(`${BASE}/uploads/${id}/import`);
  return data.data;
}

// -- Variants ---------------------------------------------------------------

export async function listVariants(params?: {
  upload_id?: number;
  person_id?: number;
  gene?: string;
  clinvar_significance?: string;
  mapping_status?: string;
  per_page?: number;
  page?: number;
}): Promise<PaginatedResponse<GenomicVariant>> {
  const { data } = await apiClient.get<{
    data?: GenomicVariant[];
    meta?: { total?: number; page?: number; current_page?: number; per_page?: number; last_page?: number };
    total?: number;
    current_page?: number;
    per_page?: number;
    last_page?: number;
  }>(`${BASE}/variants`, { params });

  const items = Array.isArray(data?.data) ? data.data : [];
  return {
    data: items,
    total: data?.meta?.total ?? data?.total ?? items.length,
    current_page: data?.meta?.page ?? data?.meta?.current_page ?? data?.current_page ?? 1,
    per_page: data?.meta?.per_page ?? data?.per_page ?? params?.per_page ?? 25,
    last_page: data?.meta?.last_page ?? data?.last_page ?? 1,
  };
}

export async function getVariant(id: number): Promise<GenomicVariant> {
  const { data } = await apiClient.get(`${BASE}/variants/${id}`);
  return data.data;
}

export async function getPatientVariantSummary(
  patientId: number,
): Promise<PatientVariantSummary> {
  const { data } = await apiClient.get<{
    success?: boolean;
    data: PatientVariantSummary;
  }>(`${BASE}/patients/${patientId}/variant-summary`);
  return data.data;
}

// -- Cohort criteria --------------------------------------------------------

export async function listCriteria(params?: {
  type?: CriteriaType;
}): Promise<GenomicCohortCriterion[]> {
  const { data } = await apiClient.get(`${BASE}/criteria`, { params });
  return data.data;
}

export async function createCriterion(payload: {
  name: string;
  criteria_type: CriteriaType;
  criteria_definition: Record<string, unknown>;
  description?: string;
  is_shared?: boolean;
}): Promise<GenomicCohortCriterion> {
  const { data } = await apiClient.post(`${BASE}/criteria`, payload);
  return data.data;
}

export async function updateCriterion(
  id: number,
  payload: Partial<{
    name: string;
    criteria_type: CriteriaType;
    criteria_definition: Record<string, unknown>;
    description: string | null;
    is_shared: boolean;
  }>
): Promise<GenomicCohortCriterion> {
  const { data } = await apiClient.put(`${BASE}/criteria/${id}`, payload);
  return data.data;
}

export async function deleteCriterion(id: number): Promise<void> {
  await apiClient.delete(`${BASE}/criteria/${id}`);
}

// -- ClinVar ----------------------------------------------------------------

export async function getClinVarStatus(): Promise<ClinVarStatus> {
  const { data } = await apiClient.get(`${BASE}/clinvar/status`);
  return data.data;
}

export async function searchClinVar(params?: {
  q?: string;
  gene?: string;
  significance?: string;
  pathogenic_only?: boolean;
  per_page?: number;
  page?: number;
}): Promise<PaginatedResponse<ClinVarVariant>> {
  const { data } = await apiClient.get<{
    data?: ClinVarVariant[];
    meta?: { total?: number; page?: number; current_page?: number; per_page?: number; last_page?: number };
    total?: number;
    current_page?: number;
    per_page?: number;
    last_page?: number;
  }>(`${BASE}/clinvar/search`, { params });

  const items = Array.isArray(data?.data) ? data.data : [];
  return {
    data: items,
    total: data?.meta?.total ?? data?.total ?? items.length,
    current_page: data?.meta?.page ?? data?.meta?.current_page ?? data?.current_page ?? 1,
    per_page: data?.meta?.per_page ?? data?.per_page ?? params?.per_page ?? 50,
    last_page: data?.meta?.last_page ?? data?.last_page ?? 1,
  };
}

export async function syncClinVar(): Promise<{
  inserted?: number;
  updated?: number;
  errors?: number;
  log_id?: number;
  sync_status?: "queued" | "running" | "completed" | "failed";
  status?: string;
  message?: string;
}> {
  const { data } = await apiClient.post(`${BASE}/clinvar/sync`, {});
  return data?.data ?? data ?? {};
}

export async function annotateClinVar(uploadId: number): Promise<{
  operation: GenomicOperation;
  upload: GenomicUpload;
  result: GenomicClinVarAnnotationResult;
}> {
  const { data } = await apiClient.post(`${BASE}/uploads/${uploadId}/annotate-clinvar`);
  return data.data;
}

// --- Gene-Drug Interactions ---

export async function getInteractions(
  params: { gene?: string; evidence_level?: string; relationship?: string; limit?: number } = {},
): Promise<GeneDrugInteraction[]> {
  const { data } = await apiClient.get("/genomics/interactions", { params });
  return data.data ?? data;
}

// --- Radiogenomics Panel (absorbed from features/radiogenomics) ---

type RawCorrelation = Partial<VariantDrugCorrelation> & {
  patient_received_drug?: boolean;
  drug_start?: string | null;
  drug_end?: string | null;
};

/** The panel names a patient's exposure `patient_received_drug`; the rest of the app reads `patient_exposed`. */
function toCorrelation(raw: RawCorrelation): VariantDrugCorrelation {
  return {
    ...(raw as VariantDrugCorrelation),
    mechanism: raw.mechanism ?? null,
    source: raw.source ?? null,
    last_verified_at: raw.last_verified_at ?? null,
    patient_exposed: raw.patient_exposed ?? raw.patient_received_drug ?? false,
    exposure_start: raw.exposure_start ?? raw.drug_start ?? null,
    exposure_end: raw.exposure_end ?? raw.drug_end ?? null,
  };
}

export async function getRadiogenomicsPanel(
  patientId: number,
): Promise<RadiogenomicsPanel> {
  const { data } = await apiClient.get(`/radiogenomics/patients/${patientId}`);
  const panel = data.data ?? data;
  return {
    imaging: { studies: panel.imaging?.studies ?? [] },
    drug_exposures: panel.drug_exposures ?? [],
    correlations: (panel.correlations ?? []).map(toCorrelation),
    recommendations: panel.recommendations ?? [],
  };
}

export async function getReferenceDrugInteractions(): Promise<ReferenceDrugInteraction[]> {
  const { data } = await apiClient.get("/radiogenomics/variant-drug-interactions");
  return data.data ?? [];
}

// --- FHIR report and canonical identifiers ---

export async function getFhirReport(patientId: number): Promise<FhirReport> {
  const { data } = await apiClient.get(`${BASE}/patients/${patientId}/fhir-report`);
  return { bundle: data.data, meta: data.meta ?? {} };
}

export async function canonicalizeVariant(variantId: number): Promise<VariantCanonicalId> {
  const { data } = await apiClient.post(`/genomic-variants/${variantId}/canonicalize`);
  return data.data;
}

// --- AI Genomic Briefing ---

export async function generateGenomicBriefing(
  payload: GenomicBriefingRequest,
): Promise<GenomicBriefingResponse> {
  const { data } = await apiClient.post<GenomicBriefingResponse>(
    "/ai/decision-support/genomic-briefing",
    payload,
  );
  return data;
}

// --- AI Variant Interpretation ---

export async function interpretVariant(
  gene: string,
  variant: string,
  cancerType?: string,
): Promise<{
  interpretation?: {
    gene: string;
    variant: string;
    classification: string;
    clinical_significance: string;
    actionable: boolean;
    targeted_therapies: string[];
    clinical_trials: string[];
    references: string[];
  } | null;
  error?: string | null;
}> {
  const { data } = await apiClient.post(
    "/ai/decision-support/variant-interpret",
    {
      gene,
      variant,
      cancer_type: cancerType ?? null,
    },
  );
  return data;
}
