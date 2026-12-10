import {
  applyThemeMode,
  nextThemeMode,
  readThemeMode,
  saveThemeMode,
  watchSystemTheme,
  type ThemeMode,
} from "./theme.ts";

/** Shared theme state so the sidebar toggle and the settings page stay in sync. */
export const theme = $state({ mode: "system" as ThemeMode });

let initialized = false;

export function initTheme(): void {
  if (initialized) return;
  initialized = true;
  theme.mode = readThemeMode();
  applyThemeMode(theme.mode);
  watchSystemTheme(() => theme.mode);
}

export function setTheme(mode: ThemeMode): void {
  theme.mode = mode;
  saveThemeMode(mode);
}

export function cycleTheme(): void {
  setTheme(nextThemeMode(theme.mode));
}
