import { AbbyAvatar } from "@/components/ui/AbbyAvatar";
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Activity, BookOpen, Megaphone, Menu, PanelRight, Search, type LucideIcon } from "lucide-react";
import { useAuthStore } from "@/stores/authStore";
import { useChannel, useChannels, useDirectMessages, useMembers } from "../api";
import { useChannelSubscription } from "../hooks/useEcho";
import { usePresence } from "../hooks/usePresence";
import AskAbbyChannel from "./abby/AskAbbyChannel";
import { AnnouncementBoard } from "./announcements/AnnouncementBoard";
import { ChannelChat } from "./ChannelChat";
import { ActivityFeed } from "./rightpanel/ActivityFeed";
import { RightPanel, type DetailsTab } from "./rightpanel/RightPanel";
import { ChannelList } from "./sidebar/ChannelList";
import { Drawer } from "@/components/ui/Drawer";
import { useElementWidth } from "@/hooks/useElementWidth";
import { OnlineUsers } from "./sidebar/OnlineUsers";
import { WikiPage } from "./wiki/WikiPage";

const VIEWS = {
  announcements: { label: "Announcements", note: "News for everyone or for one channel", icon: Megaphone },
  wiki: { label: "Knowledge Base", note: "Articles the team writes together", icon: BookOpen },
  activity: { label: "Activity", note: "What happened in the channels you can read", icon: Activity },
} satisfies Record<string, { label: string; note: string; icon: LucideIcon }>;

type View = keyof typeof VIEWS;
const VIEW_KEYS = Object.keys(VIEWS) as View[];
const DEFAULT_CHANNEL = "general";
const ASK_ABBY = "ask-abby";
export function CommonsLayout() {
  const { slug = DEFAULT_CHANNEL } = useParams<{ slug?: string }>();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const view = VIEW_KEYS.find((key) => key === params.get("view")) ?? null;
  const isAskAbby = slug === ASK_ABBY && view === null;
  const channelSlug = isAskAbby || view !== null ? "" : slug;
  const user = useAuthStore((state) => state.user);
  const { data: channels = [], isLoading } = useChannels();
  const { data: directMessages = [] } = useDirectMessages();
  const { data: channel } = useChannel(channelSlug);
  const { data: members = [] } = useMembers(channelSlug);
  const onlineUsers = usePresence();
  const [tab, setTab] = useState<DetailsTab>("members");
  const [sideOpen, setSideOpen] = useState(false);
  const { ref, width } = useElementWidth(900);
  const narrow = width < 650;
  const dockDetails = width >= 970;
  const [showDetails, setDetailsOpen] = useState<boolean | null>(null);
  const detailsOpen = showDetails ?? dockDetails;
  useChannelSubscription(channel?.id, channelSlug);

  const currentMember = members.find((member) => member.user_id === user?.id);
  const conversation = directMessages.find((item) => item.slug === slug);
  const title = view ? VIEWS[view].label : isAskAbby ? "Ask Abby" : conversation ? (conversation.other_user?.name ?? "Direct message") : `#${slug}`;
  const note = view ? VIEWS[view].note : isAskAbby ? "Your own conversation with the assistant; nobody else sees it" : channel?.type === "dm" ? "Only the two of you can read this" : channel?.description;
  const inChannel = channelSlug !== "";

  function openDetails(next: DetailsTab) {
    setTab(next);
    setDetailsOpen(true);
  }

  const navigation = (
    <nav className="commons-side-scroll" aria-label="Commons" onClick={(event) => (event.target as HTMLElement).closest(".commons-item") && setSideOpen(false)}>
      <SideLink icon={AbbyIcon} label="Ask Abby" active={isAskAbby} onClick={() => navigate(`/commons/${ASK_ABBY}`)} />
      {VIEW_KEYS.map((key) => (
        <SideLink key={key} icon={VIEWS[key].icon} label={VIEWS[key].label} active={view === key} onClick={() => navigate(`/commons/${DEFAULT_CHANNEL}?view=${key}`)} />
      ))}
      {isLoading ? <div className="skeleton skeleton-card" /> : <ChannelList channels={channels} activeSlug={inChannel ? slug : null} />}
      <OnlineUsers users={onlineUsers} />
    </nav>
  );

  return (
    <div ref={ref} className="layout-full-bleed commons" data-compact={narrow}>
      {narrow ? (
        <Drawer open={sideOpen} title="Commons" onClose={() => setSideOpen(false)}>{navigation}</Drawer>
      ) : (
        <div className="commons-side neo-surface">
          <div className="commons-side-head"><h1>Commons</h1></div>
          {navigation}
        </div>
      )}
      <section className="commons-main neo-surface" aria-label={title}>
        <div className="commons-head">
          {narrow && <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Show channels" onClick={() => setSideOpen(true)}><Menu size={18} aria-hidden="true" /></button>}
          <h2 title={title}>{title}</h2>
          {note && <p title={note}>{note}</p>}
          {inChannel && (
            <div className="commons-head-actions">
              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Search this channel" title="Search this channel" onClick={() => openDetails("search")}><Search size={16} aria-hidden="true" /></button>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={detailsOpen ? "Hide channel details" : "Show channel details"} title={detailsOpen ? "Hide channel details" : "Show channel details"} aria-expanded={detailsOpen} onClick={() => setDetailsOpen(!detailsOpen)}><PanelRight size={16} aria-hidden="true" /></button>
            </div>
          )}
        </div>
        {isAskAbby && <AskAbbyChannel />}
        {view === "announcements" && <AnnouncementBoard channels={channels} />}
        {view === "wiki" && <WikiPage />}
        {view === "activity" && <div className="commons-scroll"><div className="commons-view"><ActivityFeed /></div></div>}
        {inChannel && <ChannelChat key={slug} slug={slug} channel={channel} members={members} currentMember={currentMember} currentUserId={user?.id ?? 0} />}
      </section>
      {inChannel && detailsOpen && channel && (
        <RightPanel key={channel.id} overlay={!dockDetails} channel={channel} activeTab={tab} onTabChange={setTab} onClose={() => setDetailsOpen(false)} members={members} currentMember={currentMember} onlineUsers={onlineUsers} />
      )}
    </div>
  );
}

const AbbyIcon = () => <AbbyAvatar size={20} />;

function SideLink({ icon: Icon, label, active, onClick }: { icon: LucideIcon | typeof AbbyIcon; label: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" className="commons-item" aria-current={active ? "page" : undefined} onClick={onClick}>
      <Icon size={16} aria-hidden="true" /><span className="label">{label}</span>
    </button>
  );
}
