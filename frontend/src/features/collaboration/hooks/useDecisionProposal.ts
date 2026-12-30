import { useLayoutEffect, useRef, useState } from "react";

/** Inline proposal forms replace their opener. Restore focus when it returns
 * without taking focus when a case or session first loads. */
export function useDecisionProposal() {
  const [mode, setMode] = useState<"idle" | "editing" | "proposed">("idle");
  const trigger = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const proposing = mode === "editing";
  useLayoutEffect(() => {
    if (wasEditing.current && !proposing) trigger.current?.focus();
    wasEditing.current = proposing;
  }, [proposing]);
  return {
    trigger, proposing, proposed: mode === "proposed",
    start: () => setMode("editing"),
    onCancel: () => setMode("idle"),
    onProposed: () => setMode("proposed"),
  };
}
