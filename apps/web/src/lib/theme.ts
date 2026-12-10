export type ThemeMode = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "gira-hs-theme";
const ORDER: ThemeMode[] = ["light", "dark", "system"];

export const THEME_LABELS: Record<ThemeMode, string> = {
  light: "Light",
  dark: "Dark",
  system: "System",
};

function systemPrefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function readThemeMode(): ThemeMode {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") {
      return stored;
    }
  } catch {
    // storage blocked: fall back to system
  }
  return "system";
}

export function applyThemeMode(mode: ThemeMode): void {
  const dark = mode === "dark" || (mode === "system" && systemPrefersDark());
  document.documentElement.classList.toggle("dark", dark);
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
  applyThemeMode(mode);
}

export function nextThemeMode(mode: ThemeMode): ThemeMode {
  return ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length] ?? "system";
}

/** Re-applies the theme whenever the OS preference changes while in "system" mode. */
export function watchSystemTheme(getMode: () => ThemeMode): () => void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const listener = (): void => {
    if (getMode() === "system") {
      applyThemeMode("system");
    }
  };
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
