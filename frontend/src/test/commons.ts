import type { Announcement, Channel, ChannelMember, Message, ReviewRequest, WikiArticle } from "@/features/commons/types";
import { localIso } from "./api";

const at = localIso(2026, 4, 6, 14, 5);

export const channel = (overrides: Partial<Channel> = {}): Channel => ({
  id: 1, name: "General", slug: "general", description: null, type: "topic", visibility: "public", case_id: null, created_by: 1,
  archived_at: null, members_count: 1, created_at: at, updated_at: at, ...overrides,
});

export const member = (id: number, name: string, overrides: Partial<ChannelMember> = {}): ChannelMember => ({
  id: id + 100, channel_id: 1, user_id: id, role: "member", notification_preference: "all", last_read_at: null, joined_at: at, user: { id, name }, ...overrides,
});

export const message = (id: number, overrides: Partial<Message> = {}): Message => ({
  id, channel_id: 1, user: { id: 2, name: "Bea Holt" }, body: `Message ${id}`, body_html: null, parent_id: null, depth: 0, is_edited: false,
  edited_at: null, deleted_at: null, created_at: at, ...overrides,
});

export const announcement = (id: number, overrides: Partial<Announcement> = {}): Announcement => ({
  id, channel_id: null, user_id: 2, title: `Notice ${id}`, body: "Text", body_html: null, category: "general", is_pinned: false, expires_at: null,
  created_at: at, updated_at: at, user: { id: 2, name: "Bea Holt" }, is_bookmarked: false, ...overrides,
});

export const article = (overrides: Partial<WikiArticle> = {}): WikiArticle => ({
  id: 1, title: "Biopsy routine", slug: "biopsy-routine", body: "# Steps", body_html: null, tags: ["protocol"], created_by: 1, last_edited_by: 1,
  created_at: at, updated_at: at, author: { id: 1, name: "Ada Quill" }, last_editor: { id: 1, name: "Ada Quill" }, ...overrides,
});

export const review = (id: number, overrides: Partial<ReviewRequest> = {}): ReviewRequest => ({
  id, message_id: id, channel_id: 1, requested_by: 2, reviewer_id: null, status: "pending", comment: null, resolved_at: null, created_at: at,
  message: { id, body: `**Plan** ${id}`, user: { id: 2, name: "Bea Holt" }, created_at: at }, requester: { id: 2, name: "Bea Holt" }, reviewer: null, ...overrides,
});
