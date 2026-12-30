import type { PresenceUser } from "../../types";
import { useOpenDirectMessage } from "../../hooks/useOpenDirectMessage";
import { useAuthStore } from "@/stores/authStore";
import { Initials } from "../Initials";

export function OnlineUsers({ users }: { users: PresenceUser[] }) {
  const openDirectMessage = useOpenDirectMessage();
  const currentUserId = useAuthStore((state) => state.user?.id);
  if (users.length === 0) return null;

  return (
    <>
      <div className="commons-group">Online now ({users.length})</div>
      {users.map((user) => (
        <button key={user.id} type="button" className="commons-item" title={`Message ${user.name}`} disabled={user.id === currentUserId} onClick={() => openDirectMessage(user.id)}>
          <Initials name={user.name} small />
          <span className="label">{user.name}{user.id === currentUserId ? " (you)" : ""}</span>
          <span className="status-dot healthy" aria-hidden="true" />
        </button>
      ))}
    </>
  );
}
