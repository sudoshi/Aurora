import { useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { X } from "lucide-react";
import { AbbyReply } from "@/components/layout/abby/AbbyReply";
import { queryAbby } from "../../services/abbyService";

const EVENT = "commons:message-sent";

function questionIn(text: string): string | null {
  return /@abby\s+([\s\S]+)/i.exec(text)?.[1].trim() || null;
}

/** Answers a channel message that says "@Abby …". The answer is shown to its author and is not posted. */
export default function AbbyMentionHandler({ channelId, channelName }: { channelId: string; channelName: string }) {
  const ask = useMutation({
    mutationFn: (query: string) => queryAbby({ query, channel_id: channelId, channel_name: channelName, user_name: "" }),
  });
  const { mutate, reset } = ask;

  useEffect(() => {
    reset();
    const onSent = (event: Event) => {
      const query = questionIn((event as CustomEvent<string>).detail);
      if (query) mutate(query);
    };
    window.addEventListener(EVENT, onSent);
    return () => window.removeEventListener(EVENT, onSent);
  }, [mutate, reset, channelId]);

  if (ask.isIdle) return null;
  const retry = () => ask.variables && mutate(ask.variables);

  return (
    <section className="panel" aria-label="Answer from Abby" style={{ maxHeight: "42vh", overflowY: "auto" }}>
      <div className="section-head">
        <h3 className="section-title">Abby</h3>
        <span className="section-note">Only you can see this answer.</span>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Dismiss answer" onClick={reset}><X size={16} aria-hidden="true" /></button>
      </div>
      {ask.isPending && <p role="status" className="section-note">Abby is thinking</p>}
      {ask.isError && <AbbyReply aiStatus="unavailable" content="Your question did not reach the assistant. Your message was posted." onRetry={retry} />}
      {ask.isSuccess && (
        <AbbyReply messageId={ask.data.message_id} content={ask.data.content} aiStatus={ask.data.ai_status} evidenceGrade={ask.data.evidence_grade} disclaimer={ask.data.disclaimer} onRetry={ask.data.ai_status === "degraded" ? retry : undefined} />
      )}
    </section>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function dispatchAbbyMentionEvent(text: string): void {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: text }));
}
