import { AbbyAvatar } from "@/components/ui/AbbyAvatar";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import AbbyFeedback from "@/features/commons/components/abby/AbbyFeedback";
import { submitFeedback } from "@/features/commons/services/abbyService";

interface AbbyReplyProps {
  /** Saved replies have a numeric id and accept feedback. */
  messageId?: string;
  content: string;
  aiStatus?: "ok" | "degraded" | "unavailable";
  evidenceGrade?: string | null;
  disclaimer?: string | null;
  onRetry?: () => void;
  retryDisabled?: boolean;
}

export function AbbyReply({ messageId, content, aiStatus, evidenceGrade, disclaimer, onRetry, retryDisabled }: AbbyReplyProps) {
  const troubled = aiStatus === "degraded" || aiStatus === "unavailable";
  return (
    <div className="abby-turn">
    <AbbyAvatar size={30} />
    <div className="ai-bubble-model">
      {troubled && (
        <div role={aiStatus === "unavailable" ? "alert" : "status"}>
          <Badge variant={aiStatus === "unavailable" ? "critical" : "warning"}>{aiStatus === "unavailable" ? "AI service unavailable" : "Degraded advisory response"}</Badge>
        </div>
      )}
      <div className="prose">
        <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>{content}</ReactMarkdown>
      </div>
      {(evidenceGrade || disclaimer) && (
        <p className="section-note">{evidenceGrade && <strong>{evidenceGrade === "llm_advisory" ? "Written by a language model. " : `Evidence Grade: ${evidenceGrade}. `}</strong>}{disclaimer}</p>
      )}
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" disabled={retryDisabled} onClick={onRetry}><RotateCcw size={14} aria-hidden="true" />Retry</button>
      )}
      {!troubled && messageId && /^\d+$/.test(messageId) && <AbbyFeedback messageId={messageId} onSubmit={submitFeedback} />}
    </div>
    </div>
  );
}
