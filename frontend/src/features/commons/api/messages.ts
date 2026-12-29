import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiClient from "@/lib/api-client";
import { useRealtimeStatus } from "@/lib/useRealtime";
import type { Message } from "../types";
import { MESSAGES_KEY } from "./keys";

// ---------------------------------------------------------------------------
// API functions
// ---------------------------------------------------------------------------

export async function fetchMessages(slug: string, before?: number): Promise<Message[]> {
  const params = new URLSearchParams();
  if (before !== undefined) params.set("before", String(before));
  params.set("limit", "50");
  const { data } = await apiClient.get<{ data: Message[] }>(
    `/commons/channels/${slug}/messages?${params.toString()}`,
  );
  return data.data;
}

async function sendMessage(
  slug: string,
  body: string,
  parentId?: number,
  references?: { type: string; id: number; name: string }[],
): Promise<Message> {
  const { data } = await apiClient.post<{ data: Message }>(
    `/commons/channels/${slug}/messages`,
    { body, parent_id: parentId ?? null, references: references ?? [] },
  );
  return data.data;
}

async function updateMessage(id: number, body: string): Promise<Message> {
  const { data } = await apiClient.patch<{ data: Message }>(
    `/commons/messages/${id}`,
    { body },
  );
  return data.data;
}

async function deleteMessage(id: number): Promise<void> {
  await apiClient.delete(`/commons/messages/${id}`);
}

export interface RepliesPage {
  data: Message[];
  meta: {
    has_more: boolean;
    next_before_id: number | null;
  };
}

export async function fetchReplies(
  slug: string,
  messageId: number,
  beforeId?: number,
): Promise<RepliesPage> {
  const params = new URLSearchParams();
  if (beforeId != null) {
    params.set("before_id", String(beforeId));
  }
  const qs = params.toString();
  const url = `/commons/channels/${slug}/messages/${messageId}/replies${qs ? `?${qs}` : ""}`;
  const { data } = await apiClient.get<{
    data?: Message[];
    meta?: {
      has_more?: boolean;
      next_before_id?: number | null;
    };
  }>(url);

  return {
    data: Array.isArray(data?.data) ? data.data : [],
    meta: {
      has_more: Boolean(data?.meta?.has_more),
      next_before_id:
        typeof data?.meta?.next_before_id === "number"
          ? data.meta.next_before_id
          : null,
    },
  };
}

// ---------------------------------------------------------------------------
// TanStack Query hooks
// ---------------------------------------------------------------------------

export function useMessages(slug: string) {
  // When realtime is delivering (connected) we rely on pushed events; otherwise
  // fall back to polling so the channel never silently stops updating.
  const status = useRealtimeStatus();
  const live = status === "connected";

  return useQuery({
    queryKey: [MESSAGES_KEY, slug],
    queryFn: () => fetchMessages(slug),
    enabled: !!slug,
    refetchInterval: live ? false : 8000,
    refetchIntervalInBackground: false,
  });
}

export function useReplies(slug: string, messageId: number | null) {
  const status = useRealtimeStatus();
  const live = status === "connected";

  return useQuery({
    queryKey: [MESSAGES_KEY, slug, "replies", messageId],
    queryFn: () => fetchReplies(slug, messageId!),
    enabled: !!slug && messageId !== null,
    refetchInterval: live ? false : 8000,
    refetchIntervalInBackground: false,
  });
}

export function useSendMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      slug,
      body,
      parentId,
      references,
    }: {
      slug: string;
      body: string;
      parentId?: number;
      references?: { type: string; id: number; name: string }[];
    }) => sendMessage(slug, body, parentId, references),
    onSuccess: (_data, variables) => {
      void qc.invalidateQueries({ queryKey: [MESSAGES_KEY, variables.slug] });
      if (variables.parentId != null) {
        void qc.invalidateQueries({
          queryKey: [MESSAGES_KEY, variables.slug, "replies", variables.parentId],
        });
      }
    },
  });
}

export function useUpdateMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: string; slug: string }) =>
      updateMessage(id, body),
    onSuccess: (_updated, variables) => {
      void qc.invalidateQueries({
        queryKey: [MESSAGES_KEY, variables.slug],
      });
    },
  });
}

export function useDeleteMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteMessage(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [MESSAGES_KEY] });
    },
  });
}
