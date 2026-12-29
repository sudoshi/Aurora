import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiClient from "@/lib/api-client";
import { useRealtimeStatus } from "@/lib/useRealtime";
import type { CommonsNotification } from "../types";
import { NOTIFICATIONS_KEY } from "./keys";

// ---------------------------------------------------------------------------
// API functions
// ---------------------------------------------------------------------------

async function fetchNotifications(): Promise<CommonsNotification[]> {
  const { data } = await apiClient.get<{ data: CommonsNotification[] }>(
    "/commons/notifications",
  );
  return data.data;
}

async function fetchUnreadNotificationCount(): Promise<number> {
  const { data } = await apiClient.get<{ data: { count: number } }>(
    "/commons/notifications/unread-count",
  );
  return data.data.count;
}

async function markNotificationsRead(ids?: number[]): Promise<void> {
  await apiClient.post("/commons/notifications/mark-read", { ids: ids ?? null });
}

// ---------------------------------------------------------------------------
// TanStack Query hooks
// ---------------------------------------------------------------------------

export function useNotifications() {
  const status = useRealtimeStatus();
  const live = status === "connected";

  return useQuery({
    queryKey: [NOTIFICATIONS_KEY],
    queryFn: fetchNotifications,
    refetchInterval: live ? false : 30_000,
    refetchIntervalInBackground: false,
  });
}

export function useUnreadNotificationCount() {
  const status = useRealtimeStatus();
  const live = status === "connected";

  return useQuery({
    queryKey: [NOTIFICATIONS_KEY, "unread-count"],
    queryFn: fetchUnreadNotificationCount,
    refetchInterval: live ? 60_000 : 15_000,
    refetchIntervalInBackground: false,
    staleTime: 10_000,
  });
}

export function useMarkNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids?: number[]) => markNotificationsRead(ids),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [NOTIFICATIONS_KEY] });
    },
  });
}
