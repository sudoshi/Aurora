export interface AbbyQueryRequest {
  query: string;
  channel_id: string;
  channel_name: string;
  user_name: string;
  parent_message_id?: string;
  object_type?: string;
  object_id?: string;
  conversation_id?: number;
  page_context?: string;
}

export interface AbbyQueryResponse {
  message_id?: string;
  content: string;
  suggestions: string[];
  conversation_id?: number;
  ai_status?: "ok" | "degraded";
  evidence_grade?: string | null;
  disclaimer?: string | null;
}

export type FeedbackCategory =
  | "inaccurate_recall"
  | "wrong_source"
  | "missing_context"
  | "too_verbose"
  | "hallucination"
  | "other";

export interface AbbyFeedbackRequest {
  message_id: string;
  rating: "helpful" | "not_helpful";
  categories?: FeedbackCategory[];
  comment?: string;
}

export interface AbbyFeedbackProps {
  messageId: string;
  onSubmit: (feedback: AbbyFeedbackRequest) => Promise<void> | void;
}
