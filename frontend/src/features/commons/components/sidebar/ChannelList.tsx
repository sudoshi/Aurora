import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Archive, Plus, Search } from "lucide-react";
import type { Channel } from "../../types";
import { useDirectMessages, useUnreadCounts } from "../../api";
import { Initials } from "../Initials";
import { useOpenDirectMessage } from "../../hooks/useOpenDirectMessage";
import { ArchivedChannels } from "./ArchivedChannels";
import { CreateChannelModal } from "./CreateChannelModal";
import { NewDirectMessage } from "./NewDirectMessage";

interface ChannelListProps {
  channels: Channel[];
  /** Null while the page shows a shared view rather than a channel. */
  activeSlug: string | null;
}

export function ChannelList({ channels, activeSlug }: ChannelListProps) {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<"create" | "archived" | "message" | null>(null);
  const openDirectMessage = useOpenDirectMessage();
  const { data: unread = {} } = useUnreadCounts();
  const { data: directMessages = [] } = useDirectMessages();

  // Ask Abby has its own entry above the channels.
  const listed = channels.filter((channel) => channel.slug !== "ask-abby" && channel.name.toLowerCase().includes(search.trim().toLowerCase()));
  const groups = [
    { label: "Channels", items: listed.filter((channel) => channel.type !== "case"), canCreate: true },
    { label: "Case channels", items: listed.filter((channel) => channel.type === "case"), canCreate: false },
  ].filter((group) => group.canCreate || group.items.length > 0);

  return (
    <>
      <div className="search-bar" style={{ marginTop: 12 }}>
        <Search size={15} aria-hidden="true" />
        <input type="text" aria-label="Find a channel" placeholder="Find a channel" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      {groups.map((group) => (
        <div key={group.label}>
          <div className="commons-group">
            <span>{group.label}</span>
            {group.canCreate && (
              <span className="row-actions">
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Archived channels" title="Archived channels" onClick={() => setDialog("archived")}><Archive size={15} aria-hidden="true" /></button>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Create channel" title="Create channel" onClick={() => setDialog("create")}><Plus size={15} aria-hidden="true" /></button>
              </span>
            )}
          </div>
          {group.items.map((channel) => {
            const count = channel.slug === activeSlug ? 0 : (unread[channel.id] ?? 0);
            return (
              <button key={channel.id} type="button" className={count > 0 ? "commons-item is-unread" : "commons-item"} aria-current={channel.slug === activeSlug ? "page" : undefined} onClick={() => navigate(`/commons/${channel.slug}`)}>
                <span className="label"># {channel.slug}</span>
                {count > 0 && <span className="nav-count" title={`${count} unread`}>{count > 99 ? "99+" : count}<span className="sr-only"> unread</span></span>}
              </button>
            );
          })}
          {group.items.length === 0 && <p className="panel-empty" style={{ padding: "2px 8px" }}>No channel matches.</p>}
        </div>
      ))}
      <div className="commons-group">
        <span>Direct messages</span>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="New message" title="New message" onClick={() => setDialog("message")}><Plus size={15} aria-hidden="true" /></button>
      </div>
      {directMessages.map((conversation) => {
        const name = conversation.other_user?.name ?? "Former user";
        return (
              <button key={conversation.id} type="button" className="commons-item" aria-current={conversation.slug === activeSlug ? "page" : undefined} onClick={() => navigate(`/commons/${conversation.slug}`)}>
                <Initials name={name} small /><span className="label">{name}</span>
                {(unread[conversation.id] ?? 0) > 0 && conversation.slug !== activeSlug && <span className="nav-count">{unread[conversation.id]}<span className="sr-only"> unread</span></span>}
              </button>
        );
      })}
      {dialog === "create" && <CreateChannelModal onClose={() => setDialog(null)} />}
      {dialog === "archived" && <ArchivedChannels onClose={() => setDialog(null)} />}
      {dialog === "message" && <NewDirectMessage onClose={() => setDialog(null)} onChoose={(userId) => { setDialog(null); openDirectMessage(userId); }} />}
    </>
  );
}
