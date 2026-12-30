import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiClient from "@/lib/api-client";
import type { CalendarEvent, CalendarEventInput, CalendarFilters } from "./types";

interface CalendarPageData { data: CalendarEvent[]; meta: { total: number; page: number; last_page: number } }

async function listEvents(filters: CalendarFilters): Promise<CalendarPageData> {
  const { data } = await apiClient.get<CalendarPageData>("/events", { params: { ...filters, per_page: 50 } });
  return data;
}

export const useCalendarEvents = (filters: CalendarFilters) =>
  useQuery({ queryKey: ["calendar", filters], queryFn: () => listEvents(filters), placeholderData: keepPreviousData });

/** Adds an entry, or changes the one whose id is given. */
export function useSaveEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: number; input: CalendarEventInput }) => {
      if (id) await apiClient.put(`/events/${id}`, input);
      else await apiClient.post("/events", input);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["calendar"] }); },
  });
}

export function useDeleteEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => { await apiClient.delete(`/events/${id}`); },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["calendar"] }); },
  });
}
