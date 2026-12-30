import { useQuery } from "@tanstack/react-query";
import apiClient from "@/lib/api-client";
import type { ObjectSearchResult, ReferenceType, SearchResult } from "../types";
import { SEARCH_KEY } from "./keys";

// ---------------------------------------------------------------------------
// API functions
// ---------------------------------------------------------------------------

async function searchMessages(
  query: string,
  channel?: string,
): Promise<SearchResult[]> {
  const params = new URLSearchParams({ q: query });
  if (channel) params.set("channel", channel);
  const { data } = await apiClient.get<{ data: SearchResult[] }>(
    `/commons/messages/search?${params.toString()}`,
  );
  return data.data;
}

/** Cases and patients that a message can point to. */
async function searchObjects(query: string): Promise<ObjectSearchResult[]> {
  const { data } = await apiClient.get<{ data: Omit<ObjectSearchResult, "url">[] }>("/commons/objects/search", { params: { q: query } });
  return data.data.map((hit) => ({ ...hit, url: hit.type === "case" ? `/cases/${hit.id}` : `/profiles/${hit.id}` }));
}

/** Every visible message that points to one case or patient. */
async function fetchObjectDiscussions(type: ReferenceType, id: number): Promise<SearchResult[]> {
  const { data } = await apiClient.get<{ data: SearchResult[] }>(`/commons/objects/${type}/${id}/discussions`);
  return data.data;
}

// ---------------------------------------------------------------------------
// TanStack Query hooks
// ---------------------------------------------------------------------------

export function useSearchMessages(query: string, channel?: string) {
  return useQuery({
    queryKey: [SEARCH_KEY, query, channel],
    queryFn: () => searchMessages(query, channel),
    enabled: query.length >= 2,
    staleTime: 30_000,
  });
}

export function useSearchObjects(query: string) {
  return useQuery({
    queryKey: ["commons-objects", query],
    queryFn: () => searchObjects(query),
    enabled: query.length >= 2,
    staleTime: 30_000,
  });
}

export function useObjectDiscussions(type: ReferenceType, id: number, enabled = true) {
  return useQuery({
    queryKey: ["commons-objects", "discussions", type, id],
    queryFn: () => fetchObjectDiscussions(type, id),
    enabled,
  });
}
