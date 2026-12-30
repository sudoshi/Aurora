export interface CalendarEvent {
  id: number;
  title: string;
  time: string;
  duration: number | null;
  location: string | null;
  category: string | null;
  description: string | null;
  created_by: number | null;
  creator?: { id: number; name: string } | null;
  team_members?: { id: number; name: string; pivot?: { role: string | null } }[];
  /** Older entries can name people here; new ones do not. */
  patients?: { id: number; name: string }[];
}

export interface CalendarEventInput {
  title: string;
  time: string;
  duration: number;
  location: string;
  category: string;
  description: string | null;
  team_members: { user_id: number; role: string | null }[];
}

export interface CalendarFilters {
  search?: string;
  category?: string;
  start_date?: string;
  end_date?: string;
  order?: "asc" | "desc";
  page?: number;
}

export const EVENT_CATEGORIES = ["clinical", "educational", "research", "administrative"] as const;
