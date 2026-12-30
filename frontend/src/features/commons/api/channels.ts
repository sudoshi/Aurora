import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiClient from "@/lib/api-client";
import type { Channel, CreateChannelPayload } from "../types";
import { CHANNELS_KEY, UNREAD_KEY } from "./keys";

// ---------------------------------------------------------------------------
// API functions
// ---------------------------------------------------------------------------

async function fetchChannels(): Promise<Channel[]> {
  const { data } = await apiClient.get<{ data: Channel[] }>("/commons/channels");
  return data.data;
}

async function createChannel(payload: CreateChannelPayload): Promise<Channel> {
  const { data } = await apiClient.post<{ data: Channel }>(
    "/commons/channels",
    payload,
  );
  return data.data;
}

async function fetchChannel(slug: string): Promise<Channel> {
  const { data } = await apiClient.get<{ data: Channel }>(
    `/commons/channels/${slug}`,
  );
  return data.data;
}

async function markChannelRead(slug: string): Promise<void> {
  await apiClient.post(`/commons/channels/${slug}/read`);
}

async function updateChannel(
  slug: string,
  payload: { name?: string; description?: string; visibility?: "public" | "private" },
): Promise<Channel> {
  const { data } = await apiClient.patch<{ data: Channel }>(
    `/commons/channels/${slug}`,
    payload,
  );
  return data.data;
}

async function fetchArchivedChannels(): Promise<Channel[]> {
  const { data } = await apiClient.get<{ data: Channel[] }>("/commons/channels", { params: { archived: 1 } });
  return data.data;
}

async function restoreChannel(slug: string): Promise<void> {
  await apiClient.post(`/commons/channels/${slug}/restore`);
}

async function archiveChannel(slug: string): Promise<void> {
  await apiClient.post(`/commons/channels/${slug}/archive`);
}

// ---------------------------------------------------------------------------
// TanStack Query hooks
// ---------------------------------------------------------------------------

export function useChannels() {
  return useQuery({
    queryKey: [CHANNELS_KEY],
    queryFn: fetchChannels,
  });
}

export function useChannel(slug: string) {
  return useQuery({
    queryKey: [CHANNELS_KEY, slug],
    queryFn: () => fetchChannel(slug),
    enabled: !!slug,
  });
}

export function useCreateChannel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createChannel,
    onSuccess: () => void qc.invalidateQueries({ queryKey: [CHANNELS_KEY] }),
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: markChannelRead,
    onSuccess: () => void qc.invalidateQueries({ queryKey: [UNREAD_KEY] }),
  });
}

export function useArchiveChannel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: archiveChannel,
    onSuccess: () => void qc.invalidateQueries({ queryKey: [CHANNELS_KEY] }),
  });
}

export function useArchivedChannels() {
  return useQuery({ queryKey: [CHANNELS_KEY, "archived-list"], queryFn: fetchArchivedChannels });
}

export function useRestoreChannel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: restoreChannel,
    onSuccess: () => { void qc.invalidateQueries({ queryKey: [CHANNELS_KEY] }); },
  });
}

export function useUpdateChannel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      slug,
      payload,
    }: {
      slug: string;
      payload: { name?: string; description?: string; visibility?: "public" | "private" };
    }) => updateChannel(slug, payload),
    onSuccess: (_data, variables) => {
      void qc.invalidateQueries({ queryKey: [CHANNELS_KEY] });
      void qc.invalidateQueries({ queryKey: [CHANNELS_KEY, variables.slug] });
    },
  });
}
