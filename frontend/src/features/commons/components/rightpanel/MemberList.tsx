import { useState } from "react";
import { MessageCircle, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { apiErrorMessage } from "@/lib/api-error";
import { humanize } from "@/lib/dates";
import { PersonPicker, type Person } from "@/features/cases/components/PersonPicker";
import { usePeopleSearch } from "@/features/collaboration/hooks/usePeopleSearch";
import type { Channel, ChannelMember, PresenceUser } from "../../types";
import { useAddMember, useRemoveMember } from "../../api";
import { useOpenDirectMessage } from "../../hooks/useOpenDirectMessage";
import { Initials } from "../Initials";

const ROLE_ORDER = { owner: 0, admin: 1, member: 2 };

interface MemberListProps {
  channel: Channel;
  members: ChannelMember[];
  currentMember?: ChannelMember;
  onlineUsers: PresenceUser[];
}

export function MemberList({ channel, members, currentMember, onlineUsers }: MemberListProps) {
  const openDirectMessage = useOpenDirectMessage();
  const remove = useRemoveMember();
  const manages = currentMember !== undefined && currentMember.role !== "member";
  const online = new Set(onlineUsers.map((user) => user.id));
  const sorted = [...members].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.user.name.localeCompare(b.user.name));

  function removeMember(member: ChannelMember) {
    remove.mutate({ slug: channel.slug, memberId: member.id }, {
      onSuccess: () => toast.success(`${member.user.name} was removed from #${channel.slug}`),
      onError: (error) => toast.error(apiErrorMessage(error, "The person could not be removed.")),
    });
  }

  return (
    <>
      {manages && channel.visibility === "private" && channel.type !== "dm" && <AddPerson channel={channel} members={members} />}
      <ul className="rows">
        {sorted.map((member) => {
          const isSelf = member.id === currentMember?.id;
          return (
            <li key={member.id} className="row">
              <Initials name={member.user.name} />
              <span className="row-main">
                <span className="row-title">{member.user.name}{isSelf ? " (you)" : ""}</span>
                <span className="row-meta">{[member.role !== "member" && humanize(member.role), online.has(member.user_id) && "online"].filter(Boolean).join(", ") || "Member"}</span>
              </span>
              {!isSelf && <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Write to ${member.user.name}`} onClick={() => openDirectMessage(member.user_id)}><MessageCircle size={15} aria-hidden="true" /></button>}
              {!isSelf && manages && member.role !== "owner" && <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${member.user.name}`} title="Remove from channel" disabled={remove.isPending} onClick={() => removeMember(member)}><UserMinus size={15} aria-hidden="true" /></button>}
            </li>
          );
        })}
      </ul>
      {members.length === 0 && <p className="section-note">Nobody has joined yet.</p>}
    </>
  );
}

function AddPerson({ channel, members }: { channel: Channel; members: ChannelMember[] }) {
  const add = useAddMember();
  const [query, setQuery] = useState("");
  const [person, setPerson] = useState<Person | null>(null);
  const search = usePeopleSearch(query);
  const present = new Set(members.map((member) => member.user_id));
  const results = { ...search, data: search.data?.filter(({ id }) => !present.has(id)) };

  return (
    <div className="form-group">
      <PersonPicker id="add-person" label="Add a person" selected={person} onSelect={setPerson} query={query} onQuery={setQuery} results={results} />
      <Button disabled={!person || add.isPending} onClick={() => { if (person) add.mutate({ slug: channel.slug, userId: person.id }, { onSuccess: () => setPerson(null) }); }}>Add</Button>
      {add.isError && <p role="alert" className="form-error">{apiErrorMessage(add.error, "The person could not be added.")}</p>}
    </div>
  );
}
