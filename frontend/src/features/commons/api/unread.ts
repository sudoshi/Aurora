import { useQuery } from "@tanstack/react-query";
import apiClient from "@/lib/api-client";
import { UNREAD_KEY } from "./keys";

// ---------------------------------------------------------------------------
// API functions
// ---------------------------------------------------------------------------

interface UnreadRow {
  channel_id: number;
  unread: number;
}

/** Unread messages per channel id. */
async function fetchUnreadCounts(): Promise<Record<number, number>> {
  const { data } = await apiClient.get<{ data: UnreadRow[] | null }>("/commons/channels/unread");
  const rows = Array.isArray(data.data) ? data.data : [];
  return Object.fromEntries(rows.map((row) => [row.channel_id, Number(row.unread)]));
}

// ---------------------------------------------------------------------------
// TanStack Query hooks
// ---------------------------------------------------------------------------

export function useUnreadCounts() {
  return useQuery({
    queryKey: [UNREAD_KEY],
    queryFn: fetchUnreadCounts,
    refetchInterval: 60_000,
    staleTime: 60_000,
  });
}
