import type { Announcement } from "../../types";

export const ANNOUNCEMENT_CATEGORIES: { value: Announcement["category"]; label: string }[] = [
  { value: "general", label: "General" },
  { value: "study_recruitment", label: "Study recruitment" },
  { value: "data_update", label: "Data update" },
  { value: "milestone", label: "Milestone" },
  { value: "policy", label: "Policy" },
];
