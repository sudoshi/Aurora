import { useQuery } from "@tanstack/react-query";
import apiClient from "@/lib/api-client";
import type { RecordLane } from "@/config/lanes";

export interface WorkspaceCounts {
  patients: number;
  open_cases: number;
  upcoming_sessions: number;
  open_decisions: number;
  needs_my_vote: number;
  open_follow_ups: number;
  open_tasks: number;
  new_alerts: number;
  open_odysseys: number;
  variants: number;
  imaging_studies: number;
  open_flags: number;
}

export interface WorkspaceSession {
  id: number;
  title: string;
  scheduled_at: string;
  duration_minutes: number;
  status: string;
  session_type: string;
  session_cases_count: number;
  participants_count: number;
}

export interface WorkspaceVote {
  id: number;
  case_id: number;
  recommendation: string;
  decision_type: string;
  urgency: string;
  status: string;
  clinical_case?: { id: number; title: string } | null;
}

export interface WorkspaceTask {
  id: number;
  title: string;
  due_date: string | null;
  priority: string;
  status: string;
  patient_id: number;
  first_name: string;
  last_name: string;
}

export interface WorkspaceFollowUp {
  id: number;
  title: string;
  due_date: string | null;
  status: string;
  case_id: number;
}

export interface WorkspaceOverview {
  counts: WorkspaceCounts;
  sessions: WorkspaceSession[];
  votes_needed: WorkspaceVote[];
  tasks: WorkspaceTask[];
  follow_ups: WorkspaceFollowUp[];
}

/** Events per month ("2025-04") for each record type. */
export type LaneActivity = Partial<Record<RecordLane, Record<string, number>>>;

export type PatientCategory = "oncology" | "surgical" | "rare_disease" | "complex_medical";

export interface RosterPatient {
  id: number;
  mrn: string;
  first_name: string;
  last_name: string;
  date_of_birth: string | null;
  deceased_at: string | null;
  sex: string | null;
  category: PatientCategory;
  primary_condition: string | null;
  case: { id: number; title: string; status: string; urgency: string; clinical_question: string | null } | null;
  open_flags: number;
  open_tasks: number;
  counts: Partial<Record<RecordLane, number>>;
  activity: LaneActivity;
}

export function useWorkspaceOverview(enabled = true) {
  return useQuery({
    queryKey: ["workspace", "overview"],
    queryFn: async () => (await apiClient.get<{ data: WorkspaceOverview }>("/workspace/overview")).data.data,
    staleTime: 60_000,
    enabled,
  });
}

export function useRoster() {
  return useQuery({
    queryKey: ["workspace", "patients"],
    queryFn: async () => (await apiClient.get<{ data: RosterPatient[] }>("/workspace/patients")).data.data,
    staleTime: 60_000,
  });
}
