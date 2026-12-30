export function TypingIndicator({ isTyping }: { isTyping: boolean }) {
  return isTyping ? <p className="section-note" style={{ padding: "4px 18px" }}>Someone is typing</p> : null;
}
