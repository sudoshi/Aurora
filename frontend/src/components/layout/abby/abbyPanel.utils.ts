import type { ConversationSummary } from "@/stores/abbyStore";

export const CONTEXT_SUGGESTIONS: Record<string, string[]> = {
  patient_profile: [
    "Summarize this patient's clinical history",
    "What are the key risk factors for this patient?",
    "Help me identify potential drug interactions",
  ],
  patient_profiles: [
    "How do I search for patients by diagnosis?",
    "What clinical data is available in patient profiles?",
    "Help me find patients with similar conditions",
  ],
  cases: [
    "How do I prepare a case for tumor board review?",
    "Which fields are required for a new clinical case?",
  ],
  case_detail: [
    "Summarize the key clinical question for this case",
    "What evidence should we review before recording a decision?",
  ],
  sessions: [
    "How should we structure a multidisciplinary tumor board agenda?",
    "What decisions and follow-ups should be captured in a session?",
  ],
  decisions: [
    "Summarize open follow-up actions across recent decisions",
    "How are AI-assisted decision drafts attributed?",
  ],
  imaging: [
    "Explain RECIST vs RANO response criteria for longitudinal scans",
    "How are OHIF measurements saved to Aurora?",
  ],
  genomics: [
    "Summarize actionable variants and ClinVar classifications",
    "How do I interpret ACMG pathogenicity evidence points?",
  ],
  rare_disease: [
    "How do HPO terms and Phenopackets v2 support rare-disease workups?",
    "Explain Matchmaker Exchange search criteria",
  ],
  reanalysis: [
    "How should we prioritize high-severity ClinVar reclassification alerts?",
  ],
  copilot: [
    "How do trial matching and guideline concordance work in Aurora?",
  ],
  commons: [
    "What discussions are trending in the Commons?",
    "How do I start a clinical case discussion?",
    "Help me write a case presentation",
  ],
  administration: [
    "How do I manage user roles and permissions?",
    "How do I check system health?",
  ],
  settings: [
    "How do I update my profile settings?",
    "How do I manage my notification preferences?",
  ],
  dashboard: [
    "What do the dashboard metrics mean?",
    "How do I navigate Aurora?",
  ],
  general: [
    "What can you help me with?",
    "How do I get started with Aurora?",
    "Tell me about the clinical intelligence features",
    "How do I manage patient cases?",
  ],
};

export const CONTEXT_LABELS: Record<string, string> = {
  patient_profile: "Patient Profile",
  patient_profiles: "Patient Profiles",
  cases: "Cases",
  case_detail: "Case Detail",
  sessions: "Sessions",
  decisions: "Decisions",
  imaging: "Imaging",
  genomics: "Genomics",
  rare_disease: "Rare Disease",
  reanalysis: "Reanalysis Alerts",
  copilot: "AI Copilot",
  commons: "Commons",
  administration: "Administration",
  settings: "Settings",
  dashboard: "Dashboard",
  general: "General",
};

export interface AbbyChatResponse {
  message_id?: number | string | null;
  reply?: string;
  message?: string;
  suggestions?: string[];
  conversation_id?: number | null;
  ai_status?: "ok" | "degraded";
  evidence_grade?: string | null;
  disclaimer?: string | null;
}

export interface ConversationDetailMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  metadata?: {
    ai_status?: "ok" | "degraded";
    evidence_grade?: string | null;
    disclaimer?: string | null;
    suggestions?: string[];
  } | null;
  created_at: string;
}

export function unwrapConversationList(raw: unknown): ConversationSummary[] {
  if (Array.isArray(raw)) return raw as ConversationSummary[];
  if (raw && typeof raw === "object") {
    const obj = raw as { data?: unknown };
    if (Array.isArray(obj.data)) return obj.data as ConversationSummary[];
    if (obj.data && typeof obj.data === "object") {
      const inner = obj.data as { data?: unknown };
      if (Array.isArray(inner.data)) return inner.data as ConversationSummary[];
    }
  }
  return [];
}

export function unwrapConversationDetail(raw: unknown): {
  id?: number;
  messages: ConversationDetailMessage[];
} {
  if (!raw || typeof raw !== "object") return { messages: [] };
  const outer = raw as { data?: unknown; id?: number; messages?: unknown };
  const payload =
    outer.data && typeof outer.data === "object"
      ? (outer.data as { id?: number; messages?: unknown })
      : outer;
  return {
    id: typeof payload.id === "number" ? payload.id : undefined,
    messages: Array.isArray(payload.messages)
      ? (payload.messages as ConversationDetailMessage[])
      : [],
  };
}

export function unwrapChatResponse(raw: unknown): AbbyChatResponse {
  if (!raw || typeof raw !== "object") return {};
  const outer = raw as { data?: unknown } & AbbyChatResponse;
  if (outer.data && typeof outer.data === "object" && !Array.isArray(outer.data)) {
    return outer.data as AbbyChatResponse;
  }
  return outer;
}

export function formatRelativeTime(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}
