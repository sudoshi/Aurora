import { Drawer } from "@/components/ui/Drawer";
import { TabBar } from "@/components/ui/Tabs";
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
  overlay?: boolean;
  activeTab: DetailsTab;
  onTabChange: (tab: DetailsTab) => void;
  onClose: () => void;
  members: ChannelMember[];
  currentMember?: ChannelMember;
  onlineUsers: PresenceUser[];
}

export function RightPanel({ channel, overlay, activeTab, onTabChange, onClose, members, currentMember, onlineUsers }: RightPanelProps) {
  const { slug } = channel;
  const body = (
    <>
      <TabBar
        label="Channel details" panelId="details-panel" activeTab={activeTab} onTabChange={onTabChange}
        tabs={TABS.map(({ key, label }) => ({ id: key, label }))}
      />
      <div className="commons-details-body" role="tabpanel" id="details-panel" aria-labelledby={`details-panel-tab-${activeTab}`} tabIndex={0}>
        {activeTab === "members" && <MemberList channel={channel} members={members} currentMember={currentMember} onlineUsers={onlineUsers} />}
        {activeTab === "pinned" && <PinnedList slug={slug} />}
        {activeTab === "reviews" && <ReviewList slug={slug} />}
        {activeTab === "search" && <SearchPanel slug={slug} />}
        {activeTab === "activity" && <ActivityFeed slug={slug} />}
        {activeTab === "settings" && <ChannelSettings channel={channel} currentMember={currentMember} />}
      </div>
    </>
  );
  if (overlay) {
    return <Drawer open title="Channel details" className="commons-drawer" onClose={onClose}>{body}</Drawer>;
  }
  return (
    <aside className="commons-details neo-surface" aria-label="Channel details">
      <div className="commons-head">
        <h2>Details</h2>
        <div className="commons-head-actions">
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Close details" onClick={onClose}><X size={17} aria-hidden="true" /></button>
        </div>
      </div>
      {body}
    </aside>
  );
}
