import type { ReactionSummary } from "../../types";
import { useToggleReaction } from "../../api";
import { EMOJI } from "./emoji";

export function ReactionPills({ messageId, reactions }: { messageId: number; reactions: ReactionSummary }) {
  const toggle = useToggleReaction();
  const shown = Object.entries(reactions).filter(([key, entry]) => EMOJI[key] && entry.count > 0);
  if (shown.length === 0) return null;

  return (
    <div className="msg-extras">
      {shown.map(([key, entry]) => {
        const names = entry.users.map((user) => user.name).join(", ");
        return (
          <button
            key={key}
            type="button"
            className="filter-chip"
            aria-pressed={entry.reacted}
            aria-label={`${EMOJI[key].label}: ${entry.count}${names ? `, ${names}` : ""}`}
            title={names}
            disabled={toggle.isPending}
            onClick={() => toggle.mutate({ messageId, emoji: key })}
          >
            {EMOJI[key].emoji} <span className="num">{entry.count}</span>
          </button>
        );
      })}
    </div>
  );
}
