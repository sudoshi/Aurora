import { create } from "zustand";

interface ThrottleState {
  /** When the server accepts requests again, in epoch milliseconds. Null when nothing is waiting. */
  resumesAt: number | null;
  pause: (milliseconds: number) => void;
  clear: () => void;
}

export const useThrottleStore = create<ThrottleState>((set) => ({
  resumesAt: null,
  pause: (milliseconds) => set({ resumesAt: Date.now() + milliseconds }),
  clear: () => set({ resumesAt: null }),
}));
