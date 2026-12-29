export interface DraftSource {
  type: string;
  id: string;
  title: string;
  url: string;
}

export interface DecisionDraft {
  draft_id?: string;
  expires_at?: string;
  decision_type: string;
  recommendation: string;
  rationale: string;
  confidence: number;
  guideline_references: string[];
  sources: DraftSource[];
  model: string;
  evidence_counts: { articles: number; trials: number; variants: number };
}

export interface AiDecisionReviewPayload {
  evidence_reviewed: true;
  accepted_source_indices: number[];
  reviewer_confidence: number | null;
}

export interface RecordDecisionPayload {
  decision_type: string;
  recommendation: string;
  rationale: string;
  ai_generated: true;
  ai_model: string;
  ai_confidence: number;
  ai_sources: DraftSource[];
  draft_id?: string;
  ai_review?: AiDecisionReviewPayload;
}
