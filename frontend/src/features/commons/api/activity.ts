import { useQuery } from "@tanstack/react-query";
import apiClient from "@/lib/api-client";
import type { ActivityItem } from "../types";
import { ACTIVITIES_KEY } from "./keys";

// ---------------------------------------------------------------------------
// API functions
// ---------------------------------------------------------------------------

/** One channel's activity, or everything the user can see when no channel is given. */
async function fetchActivities(slug?: string): Promise<ActivityItem[]> {
  const { data } = slug
    ? await apiClient.get<{ data: ActivityItem[] }>(`/commons/channels/${slug}/activities`)
    : await apiClient.get<{ data: ActivityItem[] }>("/commons/activities");
  return data.data;
}

// ---------------------------------------------------------------------------
// TanStack Query hooks
// ---------------------------------------------------------------------------

export function useActivities(slug?: string) {
  return useQuery({
    queryKey: [ACTIVITIES_KEY, slug ?? "all"],
    queryFn: () => fetchActivities(slug),
    staleTime: 30_000,
  });
}
