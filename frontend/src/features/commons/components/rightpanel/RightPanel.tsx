import { X } from "lucide-react";
import type { Channel, ChannelMember, PresenceUser } from "../../types";
import { ActivityFeed } from "./ActivityFeed";
import { ChannelSettings } from "./ChannelSettings";
import { MemberList } from "./MemberList";
import { PinnedList } from "./PinnedList";
import { ReviewList } from "./ReviewList";
import { SearchPanel } from "./SearchPanel";

const TABS = [
  { key: "members", label: "People" },
  { key: "pinned", label: "Pins" },
  { key: "reviews", label: "Reviews" },
  { key: "search", label: "Search" },
  { key: "activity", label: "Activity" },
  { key: "settings", label: "Settings" },
] as const;

export type DetailsTab = (typeof TABS)[number]["key"];

interface RightPanelProps {
  channel: Channel;
  activeTab: DetailsTab;
  onTabChange: (tab: DetailsTab) => void;
  onClose: () => void;
  members: ChannelMember[];
  currentMember?: ChannelMember;
  onlineUsers: PresenceUser[];
}

export function RightPanel({ channel, activeTab, onTabChange, onClose, members, currentMember, onlineUsers }: RightPanelProps) {
  const { slug } = channel;
  return (
    <aside className="commons-details" aria-label="Channel details">
      <div className="commons-head">
        <h2>Details</h2>
        <div className="commons-head-actions">
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Close details" onClick={onClose}><X size={17} aria-hidden="true" /></button>
        </div>
      </div>
      <div className="tab-bar" role="tablist" aria-label="Channel details" style={{ flexWrap: "wrap", flexShrink: 0 }}>
        {TABS.map((tab) => (
          <button key={tab.key} type="button" role="tab" id={`details-tab-${tab.key}`} aria-controls="details-panel" className="tab-item" aria-selected={activeTab === tab.key} onClick={() => onTabChange(tab.key)}>{tab.label}</button>
        ))}
      </div>
      <div className="commons-details-body" role="tabpanel" id="details-panel" aria-labelledby={`details-tab-${activeTab}`} tabIndex={0}>
        {activeTab === "members" && <MemberList channel={channel} members={members} currentMember={currentMember} onlineUsers={onlineUsers} />}
        {activeTab === "pinned" && <PinnedList slug={slug} />}
        {activeTab === "reviews" && <ReviewList slug={slug} />}
        {activeTab === "search" && <SearchPanel slug={slug} />}
        {activeTab === "activity" && <ActivityFeed slug={slug} />}
        {activeTab === "settings" && <ChannelSettings channel={channel} currentMember={currentMember} />}
      </div>
    </aside>
  );
}
