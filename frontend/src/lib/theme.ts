export type Theme = "night" | "day";

const STORAGE_KEY = "aurora-theme";

export function storedTheme(): Theme {
  try {
    return localStorage.getItem(STORAGE_KEY) === "day" ? "day" : "night";
  } catch {
    return "night";
  }
}

export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Restricted storage: the choice lasts for this page only.
  }
}

export function applyStoredTheme(): void {
  document.documentElement.dataset.theme = storedTheme();
}
