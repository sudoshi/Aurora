import apiClient from "@/lib/api-client";
import type {
  PatientProfile,
  PatientProfileSection,
  PatientStats,
  ClinicalPatient,
  ClinicalNote,
  ClinicalDomain,
  ClinicalEvent,
  DomainTab,
  EventPageMeta,
  PatientEventsPageResponse,
  PaginationMeta,
  CreatePatientPayload,
} from "../types/profile";

/** Opt-in per-domain event page size for interactive patient profile & case overview views. */
export const PROFILE_EVENT_PAGE_LIMIT = 300;

/** Default clinical sections for the interactive patient profile view (notes & genomics load from dedicated endpoints). */
export const PROFILE_VIEW_SECTIONS: readonly PatientProfileSection[] = [
  "conditions",
  "medications",
  "procedures",
  "measurements",
  "observations",
  "visits",
  "imaging",
  "condition_eras",
  "drug_eras",
  "observation_periods",
];

/** Minimal clinical sections needed by Abby Copilot decision support. */
export const COPILOT_PROFILE_SECTIONS: readonly PatientProfileSection[] = [
  "conditions",
  "medications",
];

type RawPatientStats = Partial<PatientStats> & Record<string, unknown>;

function toCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function normalizePatientStats(raw: RawPatientStats | null | undefined): PatientStats {
  const imagingCount = toCount(raw?.imaging_studies ?? raw?.imaging);
  const genomicsCount = toCount(raw?.genomic_variants ?? raw?.genomics);
  return {
    conditions: toCount(raw?.conditions),
    medications: toCount(raw?.medications),
    procedures: toCount(raw?.procedures),
    measurements: toCount(raw?.measurements),
    observations: toCount(raw?.observations),
    visits: toCount(raw?.visits),
    notes: toCount(raw?.notes),
    imaging: imagingCount,
    genomics: genomicsCount,
    imaging_studies: imagingCount,
    genomic_variants: genomicsCount,
  };
}

// ---------------------------------------------------------------------------
// Patient list (paginated)
// ---------------------------------------------------------------------------

export interface PatientListResponse {
  data: ClinicalPatient[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export async function fetchPatients(
  page = 1,
  perPage = 50,
): Promise<PatientListResponse> {
  const { data } = await apiClient.get<{ success: boolean; data: PatientListResponse }>(
    `/patients`,
    { params: { page, per_page: perPage } },
  );
  return data.data;
}

// ---------------------------------------------------------------------------
// Patient profile
// ---------------------------------------------------------------------------

export interface FetchPatientProfileOptions {
  recordsOnly?: boolean;
  eventLimit?: number;
}

export async function fetchPatientProfile(
  patientId: number,
  sections?: readonly PatientProfileSection[],
  options?: FetchPatientProfileOptions,
): Promise<PatientProfile> {
  const params: Record<string, string | number> = {};
  if (sections && sections.length > 0) {
    params.sections = sections.join(",");
  }
  if (options?.recordsOnly !== false) {
    params.records_only = 1;
  }
  if (options?.eventLimit != null && options.eventLimit > 0) {
    params.event_limit = options.eventLimit;
  }
  const { data } = await apiClient.get<{ success: boolean; data: PatientProfile }>(
    `/patients/${patientId}/profile`,
    Object.keys(params).length > 0 ? { params } : undefined,
  );
  return data.data;
}

export async function fetchPatientEventsPage(
  patientId: number,
  domain: ClinicalDomain,
  cursor: string,
  limit = PROFILE_EVENT_PAGE_LIMIT,
): Promise<PatientEventsPageResponse> {
  const { data } = await apiClient.get<{
    success?: boolean;
    data?: ClinicalEvent[];
    meta?: Partial<EventPageMeta>;
  }>(`/patients/${patientId}/events`, {
    params: { domain, limit, cursor },
  });
  const items = Array.isArray(data?.data) ? data.data : [];
  const rawMeta = data?.meta ?? {};
  return {
    data: items,
    meta: {
      total: typeof rawMeta.total === "number" && Number.isFinite(rawMeta.total)
        ? rawMeta.total
        : items.length,
      has_more: Boolean(rawMeta.has_more),
      next_cursor: typeof rawMeta.next_cursor === "string" && rawMeta.next_cursor.length > 0
        ? rawMeta.next_cursor
        : null,
    },
  };
}

export async function downloadPatientEventsCsvFromServer(
  patientId: number,
  domain: DomainTab,
  filename: string,
): Promise<void> {
  const response = await apiClient.get<Blob>(`/patients/${patientId}/events.csv`, {
    params: { domain },
    responseType: "blob",
  });
  const blob =
    response.data instanceof Blob
      ? response.data
      : new Blob([String(response.data ?? "")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Patient stats
// ---------------------------------------------------------------------------

export async function fetchPatientStats(
  patientId: number,
): Promise<PatientStats> {
  const { data } = await apiClient.get<{ success: boolean; data: RawPatientStats }>(
    `/patients/${patientId}/stats`,
  );
  return normalizePatientStats(data.data);
}

// ---------------------------------------------------------------------------
// Patient search
// ---------------------------------------------------------------------------

export async function searchPatients(
  query: string,
  limit = 20,
): Promise<ClinicalPatient[]> {
  const { data } = await apiClient.get<{ success: boolean; data: ClinicalPatient[] }>(
    `/patients/search`,
    { params: { q: query, limit } },
  );
  return data.data;
}

// ---------------------------------------------------------------------------
// Patient notes (paginated)
// ---------------------------------------------------------------------------

export interface NotesPaginatedResponse {
  data: ClinicalNote[];
  meta: PaginationMeta;
}

export async function fetchPatientNotes(
  patientId: number,
  page = 1,
  perPage = 50,
): Promise<NotesPaginatedResponse> {
  const { data } = await apiClient.get<NotesPaginatedResponse>(
    `/patients/${patientId}/notes`,
    { params: { page, per_page: perPage } },
  );
  return data;
}

// ---------------------------------------------------------------------------
// Create patient
// ---------------------------------------------------------------------------

export async function createPatient(
  payload: CreatePatientPayload,
): Promise<ClinicalPatient> {
  const { data } = await apiClient.post<{ success: boolean; data: ClinicalPatient }>(
    `/patients`,
    payload,
  );
  return data.data;
}
