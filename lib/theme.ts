import { useSyncExternalStore } from "react";

/** What the visitor chose. "device" follows the device, also when it turns dark in the evening. */
export type ThemeChoice = "light" | "dark" | "device";
export const themeChoices: readonly ThemeChoice[] = ["light", "dark", "device"];

/** `first-paint.ts` reads the same key by hand: it ships as text and can't import it. */
export const themeStorageKey = "fattah.theme.v1";
const deviceIsDark = () => (typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null);
const listeners = new Set<() => void>();
let chosen: ThemeChoice | null = null;
let listening = false;

function saved(): ThemeChoice {
  try {
    const value = window.localStorage.getItem(themeStorageKey);
    return value === "light" || value === "dark" ? value : "device";
  } catch {
    return "device";
  }
}

export function themeChoice(): ThemeChoice {
  return chosen ?? saved();
}

export function shownTheme(): "light" | "dark" {
  const choice = themeChoice();
  if (choice !== "device") return choice;
  return deviceIsDark()?.matches ? "dark" : "light";
}

function apply() {
  document.documentElement.dataset.theme = shownTheme();
  listeners.forEach((listener) => listener());
}

function listen() {
  if (listening) return;
  listening = true;
  deviceIsDark()?.addEventListener?.("change", apply);
  window.addEventListener("storage", (event) => {
    if (event.key !== themeStorageKey) return;
    chosen = null;
    apply();
  });
}

export function onTheme(listener: () => void) {
  listen();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setThemeChoice(choice: ThemeChoice) {
  chosen = choice;
  try {
    window.localStorage.setItem(themeStorageKey, choice);
  } catch {
    // Storage can be blocked; the choice still holds for this visit.
  }
  apply();
}

/** Null until the page hydrates: the server can't know the choice. */
export function useThemeChoice() {
  return useSyncExternalStore<ThemeChoice | null>(onTheme, themeChoice, () => null);
}

export function useShownTheme() {
  return useSyncExternalStore<"light" | "dark" | null>(onTheme, shownTheme, () => null);
}
