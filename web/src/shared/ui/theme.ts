import { useSyncExternalStore } from "react";

/**
 * Norn's looks (design §9.6). "norse" is the original design board and the default;
 * "candlelit" is the castle theme: stone, candles, banners and parchment.
 * The choice is per browser (localStorage), applied as <html data-theme="…">, so every
 * colour and font comes from the tokens in styles/tokens.css.
 */
export const THEMES = [
  { id: "norse", name: "Norse" },
  { id: "candlelit", name: "Candlelit" },
] as const;

export type Theme = (typeof THEMES)[number]["id"];

const STORAGE_KEY = "norn.theme";
const listeners = new Set<() => void>();

function isTheme(value: unknown): value is Theme {
  return THEMES.some((t) => t.id === value);
}

export function getTheme(): Theme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return isTheme(saved) ? saved : "norse";
  } catch {
    return "norse"; // Storage can be blocked (private mode); fall back quietly.
  }
}

/** Puts the current theme on <html>. Called once before the first render (main.tsx). */
export function applyTheme(theme: Theme = getTheme()) {
  document.documentElement.dataset.theme = theme;
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Not saved, but still switch for this visit.
  }
  applyTheme(theme);
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** The current theme, re-rendering when it changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, getTheme, () => "norse");
}
