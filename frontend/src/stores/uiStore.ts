import { create } from "zustand";
import { setTheme, storedTheme, type Theme } from "@/lib/theme";

const NAV_KEY = "aurora-nav-collapsed";

function storedNavCollapsed(): boolean {
  try {
    return localStorage.getItem(NAV_KEY) === "true";
  } catch {
    return false;
  }
}

interface UiState {
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleCommandPalette: () => void;
  navCollapsed: boolean;
  toggleNavCollapsed: () => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  theme: Theme;
  chooseTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

export const useUiStore = create<UiState>()((set, get) => ({
  commandPaletteOpen: false,
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  toggleCommandPalette: () => set((s) => ({ commandPaletteOpen: !s.commandPaletteOpen })),
  navCollapsed: storedNavCollapsed(),
  toggleNavCollapsed: () => {
    const navCollapsed = !get().navCollapsed;
    try {
      localStorage.setItem(NAV_KEY, String(navCollapsed));
    } catch {
      // Restricted storage: keep the choice in memory.
    }
    set({ navCollapsed });
  },
  mobileNavOpen: false,
  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),
  theme: storedTheme(),
  chooseTheme: (theme) => {
    setTheme(theme);
    set({ theme });
  },
  toggleTheme: () => get().chooseTheme(get().theme === "night" ? "day" : "night"),
}));
