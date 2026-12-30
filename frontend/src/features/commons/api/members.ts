import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiClient from "@/lib/api-client";
import type { ChannelMember } from "../types";
import { CHANNELS_KEY, MEMBERS_KEY } from "./keys";

// ---------------------------------------------------------------------------
// API functions
// ---------------------------------------------------------------------------

async function fetchMembers(slug: string): Promise<ChannelMember[]> {
  const { data } = await apiClient.get<{ data: ChannelMember[] }>(
    `/commons/channels/${slug}/members`,
  );
  return data.data;
}

/** Joins a public channel, or adds a person to a private one. */
async function addMember(slug: string, userId?: number): Promise<ChannelMember> {
  const { data } = await apiClient.post<{ data: ChannelMember }>(
    `/commons/channels/${slug}/members`,
    userId ? { user_id: userId } : {},
  );
  return data.data;
}

/** Leaves a channel, or removes someone else when the caller manages it. */
async function removeMember(slug: string, memberId: number): Promise<void> {
  await apiClient.delete(`/commons/channels/${slug}/members/${memberId}`);
}

async function updateNotificationPreference(
  slug: string,
  memberId: number,
  preference: "all" | "mentions" | "none",
): Promise<ChannelMember> {
  const { data } = await apiClient.patch<{ data: ChannelMember }>(
    `/commons/channels/${slug}/members/${memberId}`,
    { notification_preference: preference },
  );
  return data.data;
}

// ---------------------------------------------------------------------------
// TanStack Query hooks
// ---------------------------------------------------------------------------

export function useMembers(slug: string) {
  return useQuery({
    queryKey: [MEMBERS_KEY, slug],
    queryFn: () => fetchMembers(slug),
    enabled: !!slug,
  });
}

export function useAddMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, userId }: { slug: string; userId?: number }) => addMember(slug, userId),
    onSuccess: (_data, { slug }) => {
      void qc.invalidateQueries({ queryKey: [CHANNELS_KEY] });
      void qc.invalidateQueries({ queryKey: [MEMBERS_KEY, slug] });
    },
  });
}

export function useRemoveMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, memberId }: { slug: string; memberId: number }) => removeMember(slug, memberId),
    onSuccess: (_data, { slug }) => {
      void qc.invalidateQueries({ queryKey: [CHANNELS_KEY] });
      void qc.invalidateQueries({ queryKey: [MEMBERS_KEY, slug] });
    },
  });
}

export function useUpdateNotificationPreference() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      slug,
      memberId,
      preference,
    }: {
      slug: string;
      memberId: number;
      preference: "all" | "mentions" | "none";
    }) => updateNotificationPreference(slug, memberId, preference),
    onSuccess: (_data, variables) => {
      void qc.invalidateQueries({ queryKey: [MEMBERS_KEY, variables.slug] });
    },
  });
}
