import { useEffect, useState, type KeyboardEvent, type RefObject } from "react";
import { Send } from "lucide-react";

const MAX_LENGTH = 4000;

interface AbbyComposerProps {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  placeholder: string;
  disabled: boolean;
  onSend: (text: string) => void;
}

export function AbbyComposer({ inputRef, placeholder, disabled, onSend }: AbbyComposerProps) {
  const [text, setText] = useState("");

  useEffect(() => {
    const node = inputRef.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 120)}px`;
  }, [text, inputRef]);

  function submit() {
    if (disabled || !text.trim()) return;
    onSend(text);
    setText("");
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && !event.repeat) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <div className="ai-panel-footer">
      <div className="ai-input">
        <textarea ref={inputRef} aria-label={placeholder} placeholder={placeholder} rows={1} maxLength={MAX_LENGTH} value={text} onChange={(event) => setText(event.target.value)} onKeyDown={onKeyDown} />
        <button type="button" className="ai-send-btn" aria-label="Send message" disabled={disabled || !text.trim()} onClick={submit}><Send size={16} aria-hidden="true" /></button>
      </div>
      <p className="form-helper">Research use only. Check clinical guidance against its source.</p>
    </div>
  );
}
