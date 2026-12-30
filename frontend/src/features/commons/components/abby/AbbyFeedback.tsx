import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { AbbyFeedbackProps, AbbyFeedbackRequest, FeedbackCategory } from "../../types/abby";

const CATEGORIES: { value: FeedbackCategory; label: string }[] = [
  { value: "inaccurate_recall", label: "Got the facts wrong" },
  { value: "wrong_source", label: "Cited the wrong source" },
  { value: "missing_context", label: "Missed context" },
  { value: "hallucination", label: "Made something up" },
  { value: "too_verbose", label: "Too long" },
  { value: "other", label: "Other" },
];

export default function AbbyFeedback({ messageId, onSubmit }: AbbyFeedbackProps) {
  const [state, setState] = useState<"idle" | "explaining" | "saving" | "saved">("idle");
  const [failed, setFailed] = useState(false);
  const [categories, setCategories] = useState<FeedbackCategory[]>([]);
  const [comment, setComment] = useState("");

  async function submit(feedback: Omit<AbbyFeedbackRequest, "message_id">, fallback: "idle" | "explaining") {
    setState("saving");
    setFailed(false);
    try {
      await onSubmit({ message_id: messageId, ...feedback });
      setState("saved");
    } catch {
      setFailed(true);
      setState(fallback);
    }
  }

  if (state === "saved") return <p role="status" className="section-note">Thank you for your feedback.</p>;

  return (
    <div>
      <div className="toolbar" style={{ gap: 4 }}>
        <Button size="sm" variant="ghost" disabled={state === "saving"} onClick={() => void submit({ rating: "helpful" }, "idle")}>Helpful</Button>
        <Button size="sm" variant="ghost" disabled={state === "saving"} aria-expanded={state === "explaining"} onClick={() => setState("explaining")}>Not helpful</Button>
      </div>
      {failed && <p role="alert" className="form-error">Failed to save feedback. Please try again.</p>}
      {state === "explaining" && (
        <div className="panel panel-inset" style={{ padding: 12, marginTop: 6 }}>
          <p className="form-label">What went wrong?</p>
          <div className="ai-suggestions">
            {CATEGORIES.map(({ value, label }) => (
              <button key={value} type="button" className="filter-chip" aria-pressed={categories.includes(value)} onClick={() => setCategories(categories.includes(value) ? categories.filter((item) => item !== value) : [...categories, value])}>{label}</button>
            ))}
          </div>
          <input className="form-input" style={{ margin: "10px 0" }} aria-label="Add a note" placeholder="Add a note (optional)" maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)} />
          <div className="toolbar">
            <Button size="sm" onClick={() => void submit({ rating: "not_helpful", categories: categories.length > 0 ? categories : undefined, comment: comment.trim() || undefined }, "explaining")}>Send feedback</Button>
            <Button size="sm" variant="ghost" onClick={() => setState("idle")}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}
