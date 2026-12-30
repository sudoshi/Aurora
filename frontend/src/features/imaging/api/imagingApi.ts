import apiClient from "@/lib/api-client";
import type {
  ImagingStats,
  ImagingStudy,
  ImagingFeature,
  ImagingIngestionRun,
  ImagingCohortCriterion,
  ImagingMeasurement,
  ImagingResponseAssessment,
  PopulationAnalytics,
  PatientTimeline,
  PatientWithImaging,
  MeasurementTrend,
  PaginatedResponse,
  ResponsePreview,
  SuggestedTemplate,
  ApiPaginatedResponse,
} from "../types";

function normalizePaginated<T>(payload: ApiPaginatedResponse<T>): PaginatedResponse<T> {
  const meta = payload.meta ?? {};

  return {
    data: payload.data ?? [],
    current_page: payload.current_page ?? meta.current_page ?? meta.page ?? 1,
    last_page: payload.last_page ?? meta.last_page ?? 1,
    per_page: payload.per_page ?? meta.per_page ?? payload.data?.length ?? 0,
    total: payload.total ?? meta.total ?? payload.data?.length ?? 0,
  };
}

export const imagingApi = {
  // Stats
  getStats: () =>
    apiClient.get<{ data: ImagingStats }>("/imaging/stats").then((r) => r.data.data),

  // Studies
  getStudies: (params?: {
    modality?: string;
    person_id?: number;
    per_page?: number;
    page?: number;
  }) =>
    apiClient
      .get<ApiPaginatedResponse<ImagingStudy>>("/imaging/studies", { params })
      .then((r) => normalizePaginated(r.data)),

  getStudy: (id: number) =>
    apiClient.get<{ data: ImagingStudy }>(`/imaging/studies/${id}`).then((r) => r.data.data),

  indexFromDicomweb: (payload: { limit?: number; modality?: string }) =>
    apiClient
      .post<{ data: ImagingIngestionRun }>(
        "/imaging/studies/index-from-dicomweb",
        payload,
      )
      .then((r) => r.data.data),

  indexSeries: (studyId: number) =>
    apiClient
      .post<{ data: { indexed: number; updated: number; errors: number; series_total: number } }>(
        `/imaging/studies/${studyId}/index-series`,
      )
      .then((r) => r.data.data),

  extractNlp: (studyId: number) =>
    apiClient
      .post<{ data: { extracted: number; mapped: number; errors: number } }>(
        `/imaging/studies/${studyId}/extract-nlp`,
      )
      .then((r) => r.data.data),

  getIngestionRuns: (params?: { status?: string; run_type?: string; per_page?: number }) =>
    apiClient
      .get<ApiPaginatedResponse<ImagingIngestionRun>>("/imaging/ingestion-runs", { params })
      .then((r) => normalizePaginated(r.data)),

  // Features
  getFeatures: (params?: {
    study_id?: number;
    person_id?: number;
    page?: number;
    feature_type?: string;
    per_page?: number;
  }) =>
    apiClient
      .get<ApiPaginatedResponse<ImagingFeature>>("/imaging/features", { params })
      .then((r) => normalizePaginated(r.data)),

  // Criteria
  getCriteria: (params?: { type?: string }) =>
    apiClient
      .get<{ data: ImagingCohortCriterion[] }>("/imaging/criteria", { params })
      .then((r) => r.data.data),

  createCriterion: (payload: {
    name: string;
    criteria_type: string;
    criteria_definition: Record<string, unknown>;
    description?: string;
    is_shared?: boolean;
  }) =>
    apiClient
      .post<{ data: ImagingCohortCriterion }>("/imaging/criteria", payload)
      .then((r) => r.data.data),

  deleteCriterion: (id: number) => apiClient.delete(`/imaging/criteria/${id}`),

  // Population analytics
  getPopulationAnalytics: (modality?: string) =>
    apiClient
      .get<{ data: PopulationAnalytics }>("/imaging/analytics/population", {
        params: { modality },
      })
      .then((r) => r.data.data),

  // Local DICOM import (triggers server-side Python scan)
  importLocal: (payload: { path?: string; dir?: string }) =>
    apiClient
      .post<{ data: ImagingIngestionRun }>(
        "/imaging/import-local/trigger",
        payload,
      )
      .then((r) => r.data.data),

  // ── Imaging Outcomes Research ──────────────────────────────────────────

  // Patient timeline
  getPatientTimeline: (personId: number) =>
    apiClient
      .get<{ data: PatientTimeline }>(`/imaging/patients/${personId}/timeline`)
      .then((r) => r.data.data),

  getPatientStudies: (personId: number) =>
    apiClient
      .get<{ data: ImagingStudy[] }>(`/imaging/patients/${personId}/studies`)
      .then((r) => r.data.data),

  // Patients with imaging
  getPatientsWithImaging: (params?: {
    min_studies?: number;
    modality?: string;
    per_page?: number;
    page?: number;
  }) =>
    apiClient
      .get<ApiPaginatedResponse<PatientWithImaging>>("/imaging/patients", { params })
      .then((r) => normalizePaginated(r.data)),

  // Study-person linking
  linkStudyToPerson: (studyId: number, personId: number) =>
    apiClient
      .post<{ data: ImagingStudy }>(`/imaging/studies/${studyId}/link-person`, { person_id: personId })
      .then((r) => r.data.data),

  bulkLinkStudies: (studyIds: number[], personId: number) =>
    apiClient
      .post<{ data: { linked: number } }>("/imaging/studies/bulk-link", {
        study_ids: studyIds,
        person_id: personId,
      })
      .then((r) => r.data.data),

  // Measurements
  getStudyMeasurements: (studyId: number) =>
    apiClient
      .get<{ data: ImagingMeasurement[] }>(`/imaging/studies/${studyId}/measurements`)
      .then((r) => r.data.data),

  createMeasurement: (studyId: number, payload: {
    measurement_type: string;
    measurement_name: string;
    value_as_number: number;
    unit: string;
    body_site?: string;
    laterality?: string;
    series_id?: number;
    algorithm_name?: string;
    confidence?: number;
    measured_at?: string;
    is_target_lesion?: boolean;
    target_lesion_number?: number;
  }) =>
    apiClient
      .post<{ data: ImagingMeasurement }>(`/imaging/studies/${studyId}/measurements`, payload)
      .then((r) => r.data.data),

  updateMeasurement: (measurementId: number, payload: Partial<ImagingMeasurement>) =>
    apiClient
      .put<{ data: ImagingMeasurement }>(`/imaging/measurements/${measurementId}`, payload)
      .then((r) => r.data.data),

  deleteMeasurement: (measurementId: number) =>
    apiClient.delete(`/imaging/measurements/${measurementId}`),

  getPatientMeasurements: (personId: number, params?: {
    measurement_type?: string;
    body_site?: string;
  }) =>
    apiClient
      .get<{ data: ImagingMeasurement[] }>(`/imaging/patients/${personId}/measurements`, { params })
      .then((r) => r.data.data),

  getMeasurementTrends: (personId: number, measurementType: string, bodySite?: string) =>
    apiClient
      .get<{ data: MeasurementTrend[] }>(`/imaging/patients/${personId}/measurements/trends`, {
        params: { measurement_type: measurementType, body_site: bodySite },
      })
      .then((r) => r.data.data),

  // Response assessments
  getPatientResponseAssessments: (personId: number) =>
    apiClient
      .get<{ data: ImagingResponseAssessment[] }>(`/imaging/patients/${personId}/response-assessments`)
      .then((r) => r.data.data),

  createResponseAssessment: (personId: number, payload: {
    criteria_type: string;
    assessment_date: string;
    baseline_study_id: number;
    current_study_id: number;
    response_category: string;
    body_site?: string;
    baseline_value?: number;
    nadir_value?: number;
    current_value?: number;
    percent_change_from_baseline?: number;
    percent_change_from_nadir?: number;
    rationale?: string;
    is_confirmed?: boolean;
  }) =>
    apiClient
      .post<{ data: ImagingResponseAssessment }>(`/imaging/patients/${personId}/response-assessments`, payload)
      .then((r) => r.data.data),

  // Automated response assessment
  computeResponse: (personId: number, payload: {
    current_study_id: number;
    baseline_study_id?: number;
    criteria_type?: string;
  }) =>
    apiClient
      .post<{ data: ImagingResponseAssessment }>(`/imaging/patients/${personId}/compute-response`, payload)
      .then((r) => r.data.data),

  assessPreview: (personId: number, payload: {
    current_study_id: number;
    criteria_type?: string;
  }) =>
    apiClient
      .post<{ data: ResponsePreview }>(
        `/imaging/patients/${personId}/assess-preview`,
        payload,
      )
      .then((r) => r.data.data),

  // AI-powered measurement extraction
  aiExtractMeasurements: (studyId: number, measurementType: "tumor_volume" | "organ_volume" = "tumor_volume") =>
    apiClient
      .post<{ data: { extracted: number; measurement_types: string[] } }>(
        `/imaging/studies/${studyId}/ai-extract`,
        { measurement_type: measurementType },
      )
      .then((r) => r.data.data),

  suggestTemplate: (studyId: number) =>
    apiClient
      .get<{ data: SuggestedTemplate }>(
        `/imaging/studies/${studyId}/suggest-template`,
      )
      .then((r) => r.data.data),

  createViewerSession: async (): Promise<"connected" | "not_connected" | "error"> => {
    try {
      const res = await apiClient.post("/imaging/viewer-session");
      return res.status === 204 || (res.status >= 200 && res.status < 300)
        ? "connected"
        : "error";
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 404) return "not_connected";
      return "error";
    }
  },
};
