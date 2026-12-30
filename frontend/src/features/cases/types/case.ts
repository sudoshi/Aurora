export type CaseSpecialty = "oncology" | "surgical" | "rare_disease" | "complex_medical";
export type CaseUrgency = "routine" | "urgent" | "emergent";
export type CaseStatus = "draft" | "active" | "in_review" | "closed" | "archived";
export type CaseType = "tumor_board" | "surgical_review" | "rare_disease" | "medical_complex";
export type TeamMemberRole = "presenter" | "reviewer" | "observer" | "coordinator";

export interface CaseAgendaSession {
  id: number;
  title: string;
  status: string;
}

export interface ClinicalCase {
  id: number;
  title: string;
  specialty: CaseSpecialty;
  urgency: CaseUrgency;
  status: CaseStatus;
  patient_id: number | null;
  case_type: CaseType;
  template_id?: number | null;
  template?: CaseTemplate | null;
  state?: string | null;
  structured_data?: Record<string, string | number | boolean | null> | null;
  can_update?: boolean;
  /** Set on archived cases only. */
  can_restore?: boolean;
  allowed_transitions?: string[];
  agenda_sessions?: CaseAgendaSession[];
  annotations?: CaseAnnotation[];
  discussions?: { id: number }[];
  documents?: { id: number }[];
  decisions?: { id: number }[];
  clinical_question: string | null;
  summary: string | null;
  created_by: number;
  scheduled_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  creator?: { id: number; name: string; email: string };
  patient?: { id: number; mrn: string; first_name: string | null; last_name: string | null } | null;
  team_members?: CaseTeamMember[];
  team_members_count?: number;
  annotations_count?: number;
  discussions_count?: number;
  documents_count?: number;
  decisions_count?: number;
}

export interface CaseTeamCandidate {
  id: number;
  name: string;
}

export interface CaseTeamMember {
  id: number;
  case_id: number;
  user_id: number;
  role: TeamMemberRole;
  invited_at: string;
  accepted_at: string | null;
  user?: { id: number; name: string; email: string; avatar: string | null };
}

export interface CaseAnnotation {
  id: number;
  case_id: number;
  user_id: number;
  domain: string;
  record_ref: string | null;
  content: string;
  anchored_to: Record<string, unknown> | null;
  created_at: string;
  user?: { id: number; name: string };
}

export interface CaseDiscussion {
  id: number;
  case_id: number;
  user_id: number;
  parent_id: number | null;
  content: string;
  created_at: string;
  user?: { id: number; name: string; avatar: string | null };
  replies?: CaseDiscussion[];
  attachments?: { id: number; filename: string; size: number }[];
}

export interface CaseDocument {
  id: number;
  case_id: number;
  filename: string;
  filepath: string;
  mime_type: string;
  size: number;
  document_type: string;
  description: string | null;
  uploaded_by?: number;
  created_at: string;
  uploader?: { id: number; name: string };
}

export interface PaginatedCases {
  data: ClinicalCase[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export interface CaseFilters {
  status?: CaseStatus;
  specialty?: CaseSpecialty;
  urgency?: CaseUrgency;
  search?: string;
  page?: number;
  per_page?: number;
}

export interface CreateCaseData {
  title: string;
  specialty: CaseSpecialty;
  case_type: CaseType;
  urgency: CaseUrgency;
  clinical_question?: string | null;
  summary?: string | null;
  patient_id?: number | null;
  template_id?: number;
  structured_data?: Record<string, unknown>;
}

export interface BoardTemplateField {
  key: string;
  label: string;
  type: "string" | "number" | "boolean" | "array" | "select";
  required: boolean;
  options?: string[];
}

export interface CaseTemplate {
  id: number;
  slug: string;
  name: string;
  specialty: string;
  case_type: string;
  description: string | null;
  clinical_question_prompt?: string | null;
  recommended_tabs?: string[] | null;
  guideline_sets?: string[] | null;
  default_team_roles?: string[] | null;
  time_model: "episodic" | "episode_of_care" | "longitudinal" | "diagnostic_odyssey";
  data_schema: BoardTemplateField[] | null;
  candidacy_rubric: { key: string; label: string; required: boolean }[] | null;
  decision_types: string[] | null;
  agenda: string[] | null;
  state_machine: {
    initial: string;
    states: string[];
    transitions: { from: string; to: string; event: string }[];
  } | null;
  is_active: boolean;
}

export interface UpdateCaseData extends Partial<CreateCaseData> {
  status?: CaseStatus;
}

export interface CreateAnnotationData {
  domain: string;
  content: string;
  record_ref?: string;
  anchored_to?: Record<string, unknown>;
}
