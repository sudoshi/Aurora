import { createContext, useContext } from "react";
import type { ClinicalPatient } from "../../types/profile";

export type PanelTab = "discuss" | "tasks" | "flags" | "decisions";

export interface RecordPanel {
  patient?: ClinicalPatient;
  /** Opens the side panel; refs such as "measurement:12" anchor a new comment. */
  openPanel: (tab: PanelTab, refs?: string[]) => void;
}

export const RecordPanelContext = createContext<RecordPanel | null>(null);

export function useRecordPanel(): RecordPanel | null {
  return useContext(RecordPanelContext);
}
