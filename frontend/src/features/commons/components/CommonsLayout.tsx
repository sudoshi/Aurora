import { useParams, useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { Megaphone, BookOpen, PanelLeft, PanelRight, AlertTriangle, RefreshCw, X } from "lucide-react";
import { useChannels, useChannel, useMessages, useSendMessage, useMarkRead, useMembers, useUploadAttachment } from "../api";
import { usePresence } from "../hooks/usePresence";
import { useChannelSubscription } from "../hooks/useEcho";
import { useTypingIndicator } from "../hooks/useTypingIndicator";
import { useAuthStore } from "@/stores/authStore";
import { ChannelList } from "./sidebar/ChannelList";
import { OnlineUsers } from "./sidebar/OnlineUsers";
import { MessageList } from "./chat/MessageList";
import { MessageComposer } from "./chat/MessageComposer";
import { RightPanel } from "./rightpanel/RightPanel";
import { NotificationBell } from "./sidebar/NotificationBell";
import { AnnouncementBoard } from "./announcements/AnnouncementBoard";
import { WikiPage } from "./wiki/WikiPage";
import AskAbbyChannel from "./abby/AskAbbyChannel";
import AbbyMentionHandler from "./abby/AbbyMentionHandler";

interface FailedCommonsUpload {
  key: string;
  slug: string;
  messageId: number;
  file: File;
  error: string;
  retrying: boolean;
}

function extractUploadError(error: unknown, fileName: string): string {
  const err = error as {
    response?: { status?: number; data?: { message?: string } };
  };
  const status = err?.response?.status;
  const serverMsg = err?.response?.data?.message;
  if (
    typeof serverMsg === "string" &&
    serverMsg.trim().length > 0 &&
    (status === 403 || status === 413 || status === 422)
  ) {
    return `${fileName}: ${serverMsg.trim()}`;
  }
  return `Upload failed for ${fileName}. Your message was posted without this file.`;
}

export function CommonsLayout() {
  const { slug } = useParams<{ slug?: string }>();
  const navigate = useNavigate();
  const activeSlug = slug ?? "general";
  const isAskAbby = activeSlug === "ask-abby";
  const channelSlug = isAskAbby ? "" : activeSlug;
  const user = useAuthStore((s) => s.user);

  const { data: channels = [], isLoading: channelsLoading } = useChannels();
  const { data: channel } = useChannel(channelSlug);
  const { data: messages = [], isLoading: messagesLoading } = useMessages(channelSlug);
  const { data: members = [] } = useMembers(channelSlug);
  const sendMessage = useSendMessage();
  const uploadAttachment = useUploadAttachment();
  const markRead = useMarkRead();
  const onlineUsers = usePresence();
  const { isTyping, sendTypingWhisper } = useTypingIndicator(channel?.id);
  const [rightTab, setRightTab] = useState<"search" | "settings" | "members" | "activity" | "pinned" | "reviews">("activity");
  const [view, setView] = useState<"chat" | "announcements" | "wiki">("chat");
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [failedUploads, setFailedUploads] = useState<FailedCommonsUpload[]>([]);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  // Subscribe to real-time events for the active channel
  useChannelSubscription(channel?.id, channelSlug);

  // Mark channel as read and return to chat view when switching channels
  useEffect(() => {
    setView("chat");
    if (channelSlug) {
      markRead.mutate(activeSlug);
    }
  }, [activeSlug, channelSlug]); // eslint-disable-line react-hooks/exhaustive-deps

  // Redirect to /commons/general if no slug
  useEffect(() => {
    if (!slug && channels.length > 0) {
      navigate(`/commons/general`, { replace: true });
    }
  }, [slug, channels, navigate]);

  function uploadFilesForMessage(targetSlug: string, messageId: number, files: File[]) {
    for (const file of files) {
      void uploadAttachment
        .mutateAsync({
          slug: targetSlug,
          messageId,
          file,
        })
        .catch((err) => {
          const key = `${messageId}-${file.name}-${Date.now()}-${Math.random()}`;
          setFailedUploads((prev) => [
            ...prev,
            {
              key,
              slug: targetSlug,
              messageId,
              file,
              error: extractUploadError(err, file.name),
              retrying: false,
            },
          ]);
        });
    }
  }

  function handleRetryUpload(item: FailedCommonsUpload) {
    if (item.retrying) return;
    setUploadStatus(null);
    setFailedUploads((prev) =>
      prev.map((u) => (u.key === item.key ? { ...u, retrying: true } : u)),
    );
    void uploadAttachment
      .mutateAsync({
        slug: item.slug,
        messageId: item.messageId,
        file: item.file,
      })
      .then(() => {
        setFailedUploads((prev) => prev.filter((u) => u.key !== item.key));
        setUploadStatus(`Uploaded ${item.file.name}.`);
      })
      .catch((err) => {
        setFailedUploads((prev) =>
          prev.map((u) =>
            u.key === item.key
              ? {
                  ...u,
                  retrying: false,
                  error: extractUploadError(err, item.file.name),
                }
              : u,
          ),
        );
      });
  }

  function handleDismissFailedUpload(key: string) {
    setFailedUploads((prev) => prev.filter((u) => u.key !== key));
  }

  function handleSend(body: string, references?: { type: string; id: number; name: string }[], files?: File[]) {
    const targetSlug = activeSlug;
    setSendError(null);
    setUploadStatus(null);
    sendMessage.mutate(
      { slug: targetSlug, body, references },
      {
        onSuccess: (message) => {
          if (files && files.length > 0) {
            uploadFilesForMessage(targetSlug, message.id, files);
          }
        },
        onError: () => {
          setSendError("Unable to send message right now. Please try again.");
        },
      },
    );
  }

  const channelFailedUploads = failedUploads.filter((u) => u.slug === activeSlug);

  // Check if current user is admin/owner in this channel
  const currentMember = members.find((m) => m.user_id === user?.id);
  const isAdmin = currentMember?.role === "admin" || currentMember?.role === "owner";

  return (
    <div className="layout-full-bleed flex h-full min-w-0">
      {/* Left sidebar */}
      {leftOpen && (
        <div className="flex w-60 shrink-0 flex-col border-r border-border bg-[var(--surface-raised)]">
          <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3.5">
            <h1 className="text-[15px] font-semibold tracking-tight text-foreground">Commons</h1>
            <NotificationBell />
          </div>
          <div className="flex-1 overflow-y-auto">
            {channelsLoading ? (
              <p className="px-4 text-sm text-muted-foreground">Loading...</p>
            ) : (
              <ChannelList channels={channels} activeSlug={activeSlug} />
            )}
            <button
              type="button"
              onClick={() => setView(view === "announcements" ? "chat" : "announcements")}
              className={`mx-2 mt-2 flex w-[calc(100%-16px)] items-center gap-2 rounded px-3 py-1.5 text-xs transition-colors ${
                view === "announcements"
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Megaphone className="h-3.5 w-3.5" />
              Announcements
            </button>
            <button
              type="button"
              onClick={() => setView(view === "wiki" ? "chat" : "wiki")}
              className={`mx-2 mt-1 flex w-[calc(100%-16px)] items-center gap-2 rounded px-3 py-1.5 text-xs transition-colors ${
                view === "wiki"
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Knowledge Base
            </button>
          </div>
          <OnlineUsers users={onlineUsers} />
        </div>
      )}

      {/* Center content area */}
      <div className="flex flex-1 min-w-0 flex-col">
        <div className="flex items-center justify-between border-b border-border bg-[var(--surface-base)] px-3 py-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setLeftOpen((prev) => !prev)}
              aria-label={leftOpen ? "Hide channels sidebar" : "Show channels sidebar"}
              title={leftOpen ? "Hide channels sidebar" : "Show channels sidebar"}
              className="btn btn-ghost btn-icon btn-sm"
            >
              <PanelLeft size={16} />
            </button>
            <span className="truncate text-sm font-semibold text-foreground">
              {isAskAbby ? "Ask Abby" : channel ? `# ${channel.name}` : `# ${activeSlug}`}
            </span>
          </div>
          {!isAskAbby && (
            <button
              type="button"
              onClick={() => setRightOpen((prev) => !prev)}
              aria-label={rightOpen ? "Hide channel details" : "Show channel details"}
              title={rightOpen ? "Hide channel details" : "Show channel details"}
              className="btn btn-ghost btn-icon btn-sm"
            >
              <PanelRight size={16} />
            </button>
          )}
        </div>
        {isAskAbby ? (
          <AskAbbyChannel />
        ) : view === "announcements" ? (
          <AnnouncementBoard channelSlug={activeSlug} />
        ) : view === "wiki" ? (
          <WikiPage />
        ) : (
          <>
            <MessageList
              messages={messages}
              isLoading={messagesLoading}
              slug={activeSlug}
              currentUserId={user?.id ?? 0}
              isAdmin={isAdmin}
              isTyping={isTyping}
              lastReadAt={currentMember?.last_read_at}
            />
            {channel && (
              <AbbyMentionHandler
                channelId={String(channel.id)}
                channelName={channel.name}
              />
            )}
            {sendError && (
              <div
                role="alert"
                className="mx-5 mb-2 flex items-center justify-between gap-2 rounded-md border border-[#F0607A]/35 bg-[#F0607A]/10 px-3 py-2 text-xs text-[#F0607A]"
              >
                <span>{sendError}</span>
                <button
                  type="button"
                  aria-label="Dismiss message error"
                  onClick={() => setSendError(null)}
                  className="rounded p-0.5 hover:bg-[#F0607A]/15"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
            {uploadStatus && (
              <div
                role="status"
                aria-live="polite"
                className="mx-5 mb-2 flex items-center justify-between gap-2 rounded-md border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-3 py-2 text-xs text-[#2DD4BF]"
              >
                <span>{uploadStatus}</span>
                <button
                  type="button"
                  aria-label="Dismiss upload status"
                  onClick={() => setUploadStatus(null)}
                  className="rounded p-0.5 hover:bg-[#2DD4BF]/15"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
            {channelFailedUploads.length > 0 && (
              <div
                role="alert"
                className="mx-5 mb-2 space-y-2 rounded-md border border-[#F0607A]/35 bg-[#F0607A]/10 px-3 py-2.5 text-xs text-[#F0607A]"
              >
                {channelFailedUploads.map((item) => (
                  <div
                    key={item.key}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{item.error}</span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={item.retrying}
                        onClick={() => handleRetryUpload(item)}
                        aria-label={`Retry upload ${item.file.name}`}
                        className="inline-flex items-center gap-1 rounded border border-[#F0607A]/50 bg-[#0A0A18]/60 px-2.5 py-1 text-xs font-medium text-[#E8ECF4] hover:bg-[#0A0A18] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${item.retrying ? "animate-spin" : ""}`}
                          aria-hidden="true"
                        />
                        {item.retrying ? "Retrying..." : "Retry upload"}
                      </button>
                      <button
                        type="button"
                        disabled={item.retrying}
                        onClick={() => handleDismissFailedUpload(item.key)}
                        aria-label={`Dismiss failed upload ${item.file.name}`}
                        className="rounded p-1 text-[#F0607A] hover:bg-[#F0607A]/15 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {channel && (
              <MessageComposer
                channelName={channel.slug}
                onSend={handleSend}
                disabled={sendMessage.isPending}
                onKeyDown={sendTypingWhisper}
                members={members}
              />
            )}
          </>
        )}
      </div>

      {/* Right panel — hidden when Ask Abby is active or collapsed */}
      {!isAskAbby && rightOpen && (
        <RightPanel
          slug={activeSlug}
          activeTab={rightTab}
          onTabChange={setRightTab}
          members={members}
          channel={channel}
          currentMember={currentMember}
        />
      )}
    </div>
  );
}
