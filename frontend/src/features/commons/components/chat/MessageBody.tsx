import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { readableMentions } from "../../utils/text";

/** Mentions become inline code so Markdown leaves them alone, then render as a mention. */
function markMentions(body: string): string {
  return body.replace(/@\[\d+:[^\]]+\]/g, (token) => `\`${readableMentions(token)}\``);
}

export function MessageBody({ body }: { body: string }) {
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          code: ({ children, className }) =>
            typeof children === "string" && children.startsWith("@")
              ? <span className="mention">{children}</span>
              : <code className={className}>{children}</code>,
        }}
      >
        {markMentions(body)}
      </ReactMarkdown>
    </div>
  );
}
